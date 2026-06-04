# Discord Codex Claude Gateway

Local-first Discord gateway listener that watches for replies or mentions to a Discord bot, sends the request to `codex exec`, then replies in Discord.

## What It Does

- Responds when someone replies to the bot.
- Responds when someone mentions the bot.
- Optionally responds to DMs.
- Runs Codex through the local Codex CLI by default.
- Can be configured for other local CLIs such as Claude.
- Restricts access by guild, channel, user, or role.
- Remembers recent conversations locally.
- Accepts safe image/text attachments.
- Can capture a desktop screenshot through an explicit authorized trigger.
- Posts progress updates and reacts to messages while the local agent runs.
- Keeps secrets in `.env`, which is gitignored.

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

For local testing, fill `.env` with your Discord bot token and optionally restrict it to a test guild/channel.

For complete setup instructions, see [Developer Setup](./docs/DEVELOPER_SETUP.md).

## Discord Developer Portal

Enable these bot settings:

- `Server Members Intent`
- `Message Content Intent`

The bot also needs channel permissions to read and send messages in whichever channels you want it to answer in.

If Discord exits with `Used disallowed intents`, enable `Message Content Intent` in the Developer Portal or set this for a limited smoke test:

```env
DISCORD_ENABLE_MESSAGE_CONTENT_INTENT=false
```

Without message content, the bot can connect but cannot reliably understand reply/mention text in server channels.

## Local Defaults

The default Codex run is intentionally conservative:

```bash
codex exec --skip-git-repo-check --sandbox read-only --config 'approval_policy="never"'
```

You can change this with `.env`, but keep read-only mode for public or shared channels unless you are deliberately building an approval workflow.

## Access Control

Set at least one allowlist before using this in a shared server:

```env
DISCORD_ALLOWED_USER_IDS=123456789012345678
DISCORD_ALLOWED_ROLE_IDS=
```

If no user or role allowlist is configured, anyone inside the allowed guild/channel scope can trigger the bot. Denied users receive `RESTRICTED_MESSAGE`.

## Agent Providers

Codex is the default:

```env
AGENT_PROVIDER=codex
```

Claude CLI can be selected with:

```env
AGENT_PROVIDER=claude
AGENT_COMMAND=claude
```

For other CLIs, use `AGENT_PROVIDER=custom` and `AGENT_ARGS_TEMPLATE`.

## Useful Environment Variables

`DISCORD_ALLOWED_GUILD_IDS`

Comma-separated guild IDs where the bot may respond. Empty means all guilds.

`DISCORD_ALLOWED_CHANNEL_IDS`

Comma-separated channel IDs where the bot may respond. Empty means all channels in allowed guilds.

`DISCORD_ALLOWED_USER_IDS`

Comma-separated user IDs allowed to trigger the bot.

`DISCORD_ALLOWED_ROLE_IDS`

Comma-separated role IDs allowed to trigger the bot in servers.

`DISCORD_BLOCKED_USER_IDS`

Comma-separated user IDs that are always denied.

`DISCORD_BLOCKED_ROLE_IDS`

Comma-separated role IDs that are always denied.

`AGENT_PROVIDER`

Agent backend to use. Supported defaults are `codex`, `claude`, and `custom`.

`AGENT_WORKDIR`

Working directory for the local agent. Leave empty to use this project root.

`AGENT_TIMEOUT_MS`

Maximum time to wait for the local agent before returning a timeout message.

`MEMORY_ENABLED`

Turns local conversation memory on or off.

`MEMORY_SCOPE`

Memory scope. Use `channel`, `user`, or `guild`.

`ATTACHMENTS_ENABLED`

Allows safe image and text attachments to be downloaded into a temp folder and passed to the local agent.

`SCREENSHOT_ENABLED`

Allows authorized users to request a local desktop screenshot with configured trigger phrases like `/screenshot`.

`PROGRESS_ENABLED`

Posts and edits a progress message while the local agent is running.

`REACTIONS_ENABLED`

Adds configurable emoji reactions for started, running, done, error, and denied states.

## Deployment Notes

This is local-first, but it can be hosted anywhere that supports long-running Node processes:

- Mac mini
- VPS/EC2
- Render background worker
- Railway
- Fly.io

Never commit `.env`.

## Developer Documentation

- [Developer Setup](./docs/DEVELOPER_SETUP.md): Discord app setup, local install, environment variables, testing, and hosting checklist.
