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
