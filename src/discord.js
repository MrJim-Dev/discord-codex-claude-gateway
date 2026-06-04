import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
} from 'discord.js';
import { config } from './config.js';
import { runAgent } from './codex.js';

const activeConversations = new Set();

export function createDiscordClient() {
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.DirectMessages,
      ...(config.enableMessageContentIntent ? [GatewayIntentBits.MessageContent] : []),
    ],
    partials: [Partials.Channel, Partials.Message, Partials.User],
  });

  client.once(Events.ClientReady, () => {
    console.log(`Discord gateway ready as ${client.user.tag}`);
  });

  client.on('messageCreate', async (message) => {
    await handleMessage(client, message).catch(async (error) => {
      console.error('Message handling failed:', error);
      await safeReply(message, 'The local agent hit an error while handling that request.');
    });
  });

  return client;
}

async function handleMessage(client, message) {
  if (message.author.bot) {
    return;
  }

  const trigger = await getTrigger(client, message);

  if (!trigger.shouldRespond) {
    return;
  }

  if (!isAllowedScope(message)) {
    await denyRequest(message, 'scope');
    return;
  }

  if (!isAuthorizedUser(message)) {
    await denyRequest(message, 'user');
    return;
  }

  const lockKey = `${message.channelId}:${message.author.id}`;

  if (activeConversations.has(lockKey)) {
    await safeReply(message, 'I am still working on your previous request in this channel.');
    return;
  }

  activeConversations.add(lockKey);

  try {
    await message.channel.sendTyping().catch(() => {});
    const prompt = await buildPrompt(client, message, trigger);
    const response = await runAgent(prompt);
    await replyInChunks(message, response);
  } finally {
    activeConversations.delete(lockKey);
  }
}

function isAllowedScope(message) {
  if (message.guildId && config.allowedGuildIds.length && !config.allowedGuildIds.includes(message.guildId)) {
    return false;
  }

  if (config.allowedChannelIds.length && !config.allowedChannelIds.includes(message.channelId)) {
    return false;
  }

  return true;
}

function isAuthorizedUser(message) {
  if (config.blockedUserIds.includes(message.author.id)) {
    return false;
  }

  const roleIds = getAuthorRoleIds(message);

  if (roleIds.some((roleId) => config.blockedRoleIds.includes(roleId))) {
    return false;
  }

  const hasAllowlist = config.allowedUserIds.length || config.allowedRoleIds.length;

  if (!hasAllowlist) {
    return true;
  }

  if (config.allowedUserIds.includes(message.author.id)) {
    return true;
  }

  return roleIds.some((roleId) => config.allowedRoleIds.includes(roleId));
}

function getAuthorRoleIds(message) {
  if (!message.member?.roles?.cache) {
    return [];
  }

  return [...message.member.roles.cache.keys()];
}

async function denyRequest(message, reason) {
  if (config.logRestrictedRequests) {
    const author = `${message.author.username} (${message.author.id})`;
    console.warn(`Restricted Discord bot request denied: ${reason}; author=${author}; channel=${message.channelId}; guild=${message.guildId || 'DM'}`);
  }

  await safeReply(message, config.restrictedMessage);
}

async function getTrigger(client, message) {
  const isDm = message.channel?.type === ChannelType.DM;

  if (isDm && config.respondToDms) {
    return { shouldRespond: true, type: 'dm' };
  }

  if (config.respondToMentions && message.mentions.has(client.user)) {
    return { shouldRespond: true, type: 'mention' };
  }

  if (config.respondToReplies && message.reference?.messageId) {
    const referenced = await message.channel.messages
      .fetch(message.reference.messageId)
      .catch(() => null);

    if (referenced?.author?.id === client.user.id) {
      return {
        shouldRespond: true,
        type: 'reply',
        referencedContent: referenced.content || '',
      };
    }
  }

  return { shouldRespond: false };
}

async function buildPrompt(client, message, trigger) {
  const recentMessages = await fetchRecentMessages(message);
  const userText = cleanBotMention(client, message.content || '').trim();

  return [
    config.botSystemPrompt,
    '',
    'Discord request context:',
    `- Trigger: ${trigger.type}`,
    `- Guild: ${message.guild?.name || 'DM'}`,
    `- Channel: ${message.channel?.name || message.channelId}`,
    `- Author: ${message.member?.displayName || message.author.globalName || message.author.username}`,
    trigger.referencedContent ? `- Replied-to bot message: ${trigger.referencedContent}` : '',
    '',
    'Recent channel context:',
    recentMessages,
    '',
    'User request:',
    userText || message.content || '[no text content]',
    '',
    'Respond as the Discord bot. Keep the reply useful and concise unless the user asks for detail.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function fetchRecentMessages(message) {
  if (!message.channel?.messages?.fetch || message.channel.type === ChannelType.DM) {
    return '(No recent channel context available.)';
  }

  const messages = await message.channel.messages.fetch({ limit: 8 }).catch(() => null);

  if (!messages) {
    return '(Could not fetch recent channel context.)';
  }

  return [...messages.values()]
    .reverse()
    .map((item) => {
      const author = item.member?.displayName || item.author.globalName || item.author.username;
      return `${author}: ${item.content || '[non-text message]'}`;
    })
    .join('\n');
}

function cleanBotMention(client, content) {
  return content
    .replace(new RegExp(`<@!?${client.user.id}>`, 'g'), '')
    .trim();
}

async function safeReply(message, content) {
  await message.reply({ content, allowedMentions: { repliedUser: false } }).catch(() => {});
}

async function replyInChunks(message, content) {
  const chunks = chunkText(content, 1900);

  for (const [index, chunk] of chunks.entries()) {
    if (index === 0) {
      await message.reply({ content: chunk, allowedMentions: { repliedUser: false } });
    } else {
      await message.channel.send(chunk);
    }
  }
}

function chunkText(text, maxLength) {
  const chunks = [];
  let rest = text.trim();

  while (rest.length > maxLength) {
    const splitAt = Math.max(rest.lastIndexOf('\n', maxLength), rest.lastIndexOf(' ', maxLength));
    const index = splitAt > 0 ? splitAt : maxLength;
    chunks.push(rest.slice(0, index).trim());
    rest = rest.slice(index).trim();
  }

  if (rest) {
    chunks.push(rest);
  }

  return chunks.length ? chunks : ['Codex returned an empty response.'];
}
