import {
  AttachmentBuilder,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
} from 'discord.js';
import { collectAttachments } from './attachments.js';
import { config } from './config.js';
import { runAgent } from './codex.js';
import { appendMemory, renderMemory } from './memory.js';
import { captureScreenshot, shouldCaptureScreenshot } from './screenshot.js';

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
      await safeReact(message, config.reactionError);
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
  let progress = null;
  let attachments = null;
  let screenshot = null;

  try {
    await safeReact(message, config.reactionStarted);
    await message.channel.sendTyping().catch(() => {});
    progress = await startProgress(message);
    const userText = cleanBotMention(client, message.content || '').trim();
    attachments = await collectAttachments(message);
    if (shouldCaptureScreenshot(userText)) {
      await progress?.update('Capturing a desktop screenshot');
      screenshot = await captureScreenshot();
    }
    await progress?.update('Loading conversation memory');
    const requestAssets = mergeRequestAssets(attachments, screenshot);
    const prompt = await buildPrompt(client, message, trigger, requestAssets, userText);
    await progress?.update('Running the local agent');
    await safeReact(message, config.reactionRunning);
    const response = await runAgent(prompt, { images: requestAssets.imagePaths });

    await appendMemory(message, [
      {
        role: 'user',
        name: message.member?.displayName || message.author.globalName || message.author.username,
        content: userText || '[no text content]',
      },
      {
        role: 'assistant',
        name: client.user.username,
        content: response,
      },
    ]);

    await progress?.finish('Done. Sending the response now.');
    await safeReact(message, config.reactionDone);
    await replyInChunks(message, response, screenshotToFiles(screenshot));
  } finally {
    await attachments?.cleanup?.();
    await screenshot?.cleanup?.();
    await progress?.stop?.();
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

function mergeRequestAssets(attachments, screenshot) {
  const imagePaths = [
    ...(attachments?.imagePaths || []),
    ...(screenshot?.imagePaths || []),
  ];

  const sections = [
    attachments?.promptSection || '',
    screenshot?.promptSection || '',
  ].filter(Boolean);

  return {
    imagePaths,
    promptSection: sections.join('\n\n'),
  };
}

function screenshotToFiles(screenshot) {
  if (!screenshot?.imagePaths?.length) {
    return [];
  }

  return screenshot.imagePaths.map((filePath, index) => new AttachmentBuilder(filePath, {
    name: index === 0 ? 'desktop-screenshot.png' : `desktop-screenshot-${index + 1}.png`,
  }));
}

async function denyRequest(message, reason) {
  if (config.logRestrictedRequests) {
    const author = `${message.author.username} (${message.author.id})`;
    console.warn(`Restricted Discord bot request denied: ${reason}; author=${author}; channel=${message.channelId}; guild=${message.guildId || 'DM'}`);
  }

  await safeReact(message, config.reactionDenied);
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

async function buildPrompt(client, message, trigger, attachments, userText) {
  const recentMessages = await fetchRecentMessages(message);
  const memory = await renderMemory(message);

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
    'Conversation memory:',
    memory,
    '',
    attachments?.promptSection ? 'Attachments:' : '',
    attachments?.promptSection || '',
    attachments?.imagePaths?.length
      ? `Attached images passed to the local agent: ${attachments.imagePaths.length}`
      : '',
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

async function safeReact(message, emoji) {
  if (!config.reactionsEnabled || !emoji) {
    return;
  }

  await message.react(emoji).catch(() => {});
}

async function startProgress(message) {
  if (!config.progressEnabled) {
    return null;
  }

  const updates = config.progressUpdates.length ? config.progressUpdates : ['Working'];
  let index = 0;
  let stopped = false;
  const progressMessage = await message.reply({
    content: `${config.progressInitialMessage}\nStatus: ${updates[index]}`,
    allowedMentions: { repliedUser: false },
  }).catch(() => null);

  if (!progressMessage) {
    return null;
  }

  const timer = setInterval(() => {
    if (stopped) {
      return;
    }

    index = Math.min(index + 1, updates.length - 1);
    progressMessage.edit(`${config.progressInitialMessage}\nStatus: ${updates[index]}`).catch(() => {});
  }, config.progressIntervalMs);

  return {
    async update(status) {
      await progressMessage.edit(`${config.progressInitialMessage}\nStatus: ${status}`).catch(() => {});
    },
    async finish(status) {
      stopped = true;
      clearInterval(timer);
      await progressMessage.edit(status).catch(() => {});
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}

async function replyInChunks(message, content, files = []) {
  const chunks = chunkText(content, 1900);

  for (const [index, chunk] of chunks.entries()) {
    if (index === 0) {
      await message.reply({ content: chunk, files, allowedMentions: { repliedUser: false } });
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

  return chunks.length ? chunks : ['The local agent returned an empty response.'];
}
