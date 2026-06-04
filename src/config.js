import 'dotenv/config';
import process from 'node:process';

export function csv(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export const config = {
  discordToken: process.env.DISCORD_TOKEN,
  allowedGuildIds: csv(process.env.DISCORD_ALLOWED_GUILD_IDS),
  allowedChannelIds: csv(process.env.DISCORD_ALLOWED_CHANNEL_IDS),
  allowedUserIds: csv(process.env.DISCORD_ALLOWED_USER_IDS),
  allowedRoleIds: csv(process.env.DISCORD_ALLOWED_ROLE_IDS),
  blockedUserIds: csv(process.env.DISCORD_BLOCKED_USER_IDS),
  blockedRoleIds: csv(process.env.DISCORD_BLOCKED_ROLE_IDS),
  respondToReplies: process.env.RESPOND_TO_REPLIES !== 'false',
  respondToMentions: process.env.RESPOND_TO_MENTIONS !== 'false',
  respondToDms: process.env.RESPOND_TO_DMS !== 'false',
  enableMessageContentIntent: process.env.DISCORD_ENABLE_MESSAGE_CONTENT_INTENT !== 'false',
  restrictedMessage:
    process.env.RESTRICTED_MESSAGE ||
    'You are not authorized to use this bot. Please contact an administrator if you need access.',
  logRestrictedRequests: process.env.LOG_RESTRICTED_REQUESTS !== 'false',
  progressEnabled: process.env.PROGRESS_ENABLED !== 'false',
  progressIntervalMs: Number(process.env.PROGRESS_INTERVAL_MS || 15000),
  progressInitialMessage: process.env.PROGRESS_INITIAL_MESSAGE || 'Working on this now.',
  progressUpdates: csv(
    process.env.PROGRESS_UPDATES ||
      'Preparing the request,Running the local agent,Still working on it,Collecting the final response'
  ),
  reactionsEnabled: process.env.REACTIONS_ENABLED !== 'false',
  reactionStarted: process.env.REACTION_STARTED || '👀',
  reactionRunning: process.env.REACTION_RUNNING || '⏳',
  reactionDone: process.env.REACTION_DONE || '✅',
  reactionError: process.env.REACTION_ERROR || '⚠️',
  reactionDenied: process.env.REACTION_DENIED || '🔒',
  attachmentsEnabled: process.env.ATTACHMENTS_ENABLED !== 'false',
  attachmentMaxBytes: Number(process.env.ATTACHMENT_MAX_BYTES || 8000000),
  attachmentTextMaxChars: Number(process.env.ATTACHMENT_TEXT_MAX_CHARS || 12000),
  attachmentAllowedTypes: csv(
    process.env.ATTACHMENT_ALLOWED_TYPES ||
      'image/png,image/jpeg,image/webp,image/gif,text/plain,text/markdown,application/json,application/log'
  ),
  screenshotEnabled: process.env.SCREENSHOT_ENABLED !== 'false',
  screenshotCommand: process.env.SCREENSHOT_COMMAND || '/usr/sbin/screencapture',
  screenshotTriggers: csv(
    process.env.SCREENSHOT_TRIGGERS ||
      '/screenshot,screenshot,screeshot,screen shot,take a screenshot,send a screenshot,screenshot my desktop,screenshot of my desktop,what is on my desktop,what you can see on my desktop,what you can see in the desktop'
  ),
  memoryEnabled: process.env.MEMORY_ENABLED !== 'false',
  memoryDir: process.env.MEMORY_DIR || '.memory',
  memoryScope: process.env.MEMORY_SCOPE || 'channel',
  memoryMaxMessages: Number(process.env.MEMORY_MAX_MESSAGES || 30),
  agentProvider: process.env.AGENT_PROVIDER || 'codex',
  agentCommand: process.env.AGENT_COMMAND || process.env.CODEX_COMMAND || '',
  agentArgsTemplate: process.env.AGENT_ARGS_TEMPLATE || '',
  agentModel: process.env.AGENT_MODEL || process.env.CODEX_MODEL || '',
  agentWorkdir: process.env.AGENT_WORKDIR || process.env.CODEX_WORKDIR || process.cwd(),
  agentTimeoutMs: Number(process.env.AGENT_TIMEOUT_MS || process.env.CODEX_TIMEOUT_MS || 120000),
  agentSandbox: process.env.AGENT_SANDBOX || process.env.CODEX_SANDBOX || 'read-only',
  agentApproval: process.env.AGENT_APPROVAL || process.env.CODEX_APPROVAL || 'never',
  botSystemPrompt:
    process.env.BOT_SYSTEM_PROMPT ||
    'You are Codex helping a team through Discord. Answer concisely and practically.',
};

export function assertConfig() {
  const missing = [];

  if (!config.discordToken) {
    missing.push('DISCORD_TOKEN');
  }

  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
