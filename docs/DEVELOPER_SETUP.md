# Developer Setup Guide

This guide is for developers who want to use `discord-codex-claude-gateway` with their own Discord bot, server, and local or hosted Codex CLI environment.

## What This Project Is

`discord-codex-claude-gateway` is a reusable Discord bot listener. It connects to Discord Gateway events, watches for messages that should trigger the bot, sends those messages to `codex exec`, then posts the Codex response back to Discord.

It is designed to be:

- Local-first for safe testing on a developer machine.
- Reusable across teams, servers, and projects.
- Conservative by default, using read-only Codex execution unless you explicitly change it.
- Deployable later to any host that can run a long-lived Node.js process.

## Requirements

- Node.js `20` or newer.
- npm.
- A Discord account.
- A Discord server where you can add a bot.
- A Discord application and bot token.
- Codex CLI, Claude CLI, or another supported local agent command installed and authenticated on the machine that will run the bot.

Check Codex CLI availability with:

```bash
codex --version
```

Codex is the default provider. Claude and custom commands are optional.

## 1. Create a Discord Application

1. Open the Discord Developer Portal.
2. Create a new application.
3. Go to `Bot`.
4. Add a bot user if one does not already exist.
5. Reset or copy the bot token.
6. Store the token only in your local `.env` file.

Never commit a bot token to git.

## 2. Enable Required Discord Intents

In the Discord Developer Portal, open your application, then go to `Bot`.

Enable:

- `Server Members Intent`
- `Message Content Intent`

`Message Content Intent` is required for the bot to understand normal message text in most server channels.

If the app fails with `Used disallowed intents`, the most common cause is that `Message Content Intent` is still disabled in the Developer Portal.

For a limited connection-only smoke test, you can temporarily set:

```env
DISCORD_ENABLE_MESSAGE_CONTENT_INTENT=false
```

The bot may connect, but it will not reliably understand message text in server channels.

## 3. Invite the Bot to Your Server

In the Discord Developer Portal:

1. Go to `OAuth2`.
2. Open the URL generator.
3. Select the `bot` scope.
4. Select permissions needed for your use case.

Recommended minimum permissions:

- `View Channels`
- `Read Message History`
- `Send Messages`
- `Use Slash Commands`, if you later add slash commands.

For private testing, you may temporarily use broader permissions, but reduce them before deploying to a shared or public server.

## 4. Install the Project

```bash
npm install
cp .env.example .env
```

Open `.env` and fill in your local values.

## 5. Configure `.env`

Minimum local configuration:

```env
DISCORD_TOKEN=your_discord_bot_token
DISCORD_ALLOWED_GUILD_IDS=your_test_server_id
DISCORD_ALLOWED_CHANNEL_IDS=your_test_channel_id
DISCORD_ALLOWED_USER_IDS=your_discord_user_id
DISCORD_ALLOWED_ROLE_IDS=
DISCORD_BLOCKED_USER_IDS=
DISCORD_BLOCKED_ROLE_IDS=

RESPOND_TO_REPLIES=true
RESPOND_TO_MENTIONS=true
RESPOND_TO_DMS=true
DISCORD_ENABLE_MESSAGE_CONTENT_INTENT=true
RESTRICTED_MESSAGE="You are not authorized to use this bot. Please contact an administrator if you need access."

PROGRESS_ENABLED=true
REACTIONS_ENABLED=true
ATTACHMENTS_ENABLED=true
SCREENSHOT_ENABLED=true
MEMORY_ENABLED=true
MEMORY_SCOPE=channel

AGENT_PROVIDER=codex
AGENT_COMMAND=
AGENT_WORKDIR=
AGENT_TIMEOUT_MS=120000
AGENT_SANDBOX=read-only
AGENT_APPROVAL=never
```

### Important Environment Variables

`DISCORD_TOKEN`

Your Discord bot token. Required. Keep this secret.

`DISCORD_ALLOWED_GUILD_IDS`

Comma-separated list of Discord server IDs where the bot may respond. Leave empty to allow all guilds, but using an allowlist is safer.

`DISCORD_ALLOWED_CHANNEL_IDS`

Comma-separated list of Discord channel IDs where the bot may respond. Leave empty to allow all channels in allowed guilds.

`DISCORD_ALLOWED_USER_IDS`

Comma-separated list of Discord user IDs allowed to trigger the bot. This is strongly recommended for any bot that can access a local machine.

`DISCORD_ALLOWED_ROLE_IDS`

Comma-separated list of Discord role IDs allowed to trigger the bot in guild channels.

`DISCORD_BLOCKED_USER_IDS`

Comma-separated list of Discord user IDs that are always denied, even if they also have an allowed role.

`DISCORD_BLOCKED_ROLE_IDS`

Comma-separated list of Discord role IDs that are always denied.

`RESTRICTED_MESSAGE`

Message sent when someone triggers the bot but is not authorized.

## Conversation Memory

The gateway can remember recent conversation turns in local JSON files.

```env
MEMORY_ENABLED=true
MEMORY_DIR=.memory
MEMORY_SCOPE=channel
MEMORY_MAX_MESSAGES=30
```

Memory scopes:

- `channel`: one memory file per Discord channel or DM.
- `user`: one memory file per Discord user.
- `guild`: one memory file per guild/user pair.

The memory directory is ignored by git. Do not store secrets in conversation memory unless the machine and Discord access controls are trusted.

## Attachments and Images

The gateway can download allowed Discord attachments into a temporary folder.

```env
ATTACHMENTS_ENABLED=true
ATTACHMENT_MAX_BYTES=8000000
ATTACHMENT_TEXT_MAX_CHARS=12000
ATTACHMENT_ALLOWED_TYPES=image/png,image/jpeg,image/webp,image/gif,text/plain,text/markdown,application/json,application/log
```

Image attachments are passed to Codex with `--image`. Text-like attachments are included directly in the prompt up to `ATTACHMENT_TEXT_MAX_CHARS`.

Attachment safety defaults:

- Files are downloaded to a temporary folder.
- Temporary files are deleted after the request.
- Uploaded files are never executed.
- File size and MIME type are restricted.

Claude/custom providers receive attachment notes in the prompt. Codex additionally receives image paths through its image flag.

## Desktop Screenshot Capability

Authorized users can explicitly ask the gateway to capture the local desktop and pass the screenshot to the local agent.

```env
SCREENSHOT_ENABLED=true
SCREENSHOT_COMMAND=/usr/sbin/screencapture
SCREENSHOT_TRIGGERS=/screenshot,screenshot,screeshot,screen shot,take a screenshot,send a screenshot,screenshot my desktop,screenshot of my desktop,what is on my desktop,what you can see on my desktop,what you can see in the desktop
```

Example Discord prompts:

```text
/screenshot what is on my desktop?
```

```text
take a screenshot and tell me what you see
```

Security behavior:

- Screenshot capture runs only after user/role authorization succeeds.
- The screenshot is stored in a temporary folder.
- The screenshot is attached back to the first Discord response.
- The temporary screenshot is deleted after the request.
- The screenshot is passed to Codex as an image attachment.
- This does not grant general Finder, iCloud, file browser, or desktop-control access.

macOS permission note:

The terminal app running the gateway may need `Screen Recording` permission.

Open `System Settings > Privacy & Security > Screen & System Audio Recording`, enable the terminal app you use for `pnpm dev`, then restart that terminal app.

## Progress Updates and Reactions

The gateway can make Discord feel more alive while the local agent is running.

```env
PROGRESS_ENABLED=true
PROGRESS_INTERVAL_MS=15000
PROGRESS_INITIAL_MESSAGE="Working on this now."
PROGRESS_UPDATES=Preparing the request,Running the local agent,Still working on it,Collecting the final response

REACTIONS_ENABLED=true
REACTION_STARTED=👀
REACTION_RUNNING=⏳
REACTION_DONE=✅
REACTION_ERROR=⚠️
REACTION_DENIED=🔒
```

Progress behavior:

- Replies immediately with a status message.
- Edits that message as the request moves through stages.
- Keeps Discord typing indicators active at the beginning.
- Adds reactions for started, running, done, error, and denied states.

`RESPOND_TO_REPLIES`

When `true`, the bot responds if someone replies to one of the bot's messages.

`RESPOND_TO_MENTIONS`

When `true`, the bot responds if someone mentions the bot.

`RESPOND_TO_DMS`

When `true`, the bot responds in direct messages.

`DISCORD_ENABLE_MESSAGE_CONTENT_INTENT`

When `true`, the bot requests Discord's message content intent. This must also be enabled in the Developer Portal.

`AGENT_PROVIDER`

Local agent provider. Default is `codex`.

Supported built-in providers:

- `codex`
- `claude`
- `custom`

`AGENT_COMMAND`

Optional command override. Defaults to `codex` for `AGENT_PROVIDER=codex` and `claude` for `AGENT_PROVIDER=claude`.

`AGENT_ARGS_TEMPLATE`

Optional argument template for custom CLIs. Placeholders are quoted automatically.

Available placeholders:

- `{prompt}`
- `{promptFile}`
- `{lastMessageFile}`
- `{workdir}`
- `{model}`
- `{sandbox}`
- `{approval}`

Example custom command:

```env
AGENT_PROVIDER=custom
AGENT_COMMAND=my-agent
AGENT_ARGS_TEMPLATE="run --input {promptFile}"
```

If `{lastMessageFile}` is included, the gateway reads the final response from that file. Otherwise it uses stdout.

`AGENT_MODEL`

Optional model override.

`AGENT_WORKDIR`

Working directory where the local agent should run. If empty, the project root is used.

`AGENT_TIMEOUT_MS`

How long the bot waits for the local agent before sending a timeout response.

`AGENT_SANDBOX`

Sandbox mode for providers that support it. For Codex, the default is `read-only`.

`AGENT_APPROVAL`

Approval policy for providers that support it. For Codex, the default is `never`.

### Deprecated Codex Compatibility Variables

These still work for older `.env` files, but new setups should use `AGENT_*`:

- `CODEX_COMMAND`
- `CODEX_MODEL`
- `CODEX_WORKDIR`
- `CODEX_TIMEOUT_MS`
- `CODEX_SANDBOX`
- `CODEX_APPROVAL`

## Agent Provider Examples

### Codex

```env
AGENT_PROVIDER=codex
AGENT_COMMAND=codex
AGENT_SANDBOX=read-only
AGENT_APPROVAL=never
```

### Claude CLI

```env
AGENT_PROVIDER=claude
AGENT_COMMAND=claude
AGENT_MODEL=
```

The built-in Claude provider runs Claude in print mode and returns stdout.

### Custom CLI

```env
AGENT_PROVIDER=custom
AGENT_COMMAND=your-command
AGENT_ARGS_TEMPLATE="--input {promptFile}"
```

Use custom mode when your preferred CLI has a different non-interactive interface.

## Access Control Model

The gateway checks access in this order:

1. The message must trigger the bot by DM, mention, or reply.
2. The guild and channel must match the configured allowlists, if set.
3. The author must not be in `DISCORD_BLOCKED_USER_IDS`.
4. The author must not have a role in `DISCORD_BLOCKED_ROLE_IDS`.
5. If user or role allowlists are configured, the author must match one of them.

If no user or role allowlist is configured, anyone in the allowed guild/channel scope can trigger the bot. This is convenient for local smoke tests but not recommended for shared servers.

## 6. Run Locally

For normal local usage:

```bash
npm start
```

For development with automatic restart:

```bash
npm run dev
```

Successful startup should look similar to:

```text
Discord gateway ready as Your Bot Name#1234
```

## 7. Test in Discord

Use a test channel first.

You can trigger the bot by:

- Mentioning the bot.
- Replying to a previous bot message.
- Sending a DM, if `RESPOND_TO_DMS=true`.

Example:

```text
@YourBot say hello
```

If the bot is running locally, your local machine must stay awake and connected to the internet.

## Security Defaults

The default Codex execution mode is intentionally conservative:

```bash
codex exec --skip-git-repo-check --sandbox read-only --config 'approval_policy="never"'
```

This is safer for Discord-triggered usage because messages can come from other people.

Before allowing write access, consider adding:

- A trusted-user allowlist.
- A trusted-channel allowlist.
- Approval workflow for risky commands.
- Logging and audit records.
- Rate limiting.
- A separate Codex working directory with limited secrets.

## Hosting Notes

This project can run anywhere that supports a long-running Node.js process.

Possible hosts:

- Local Mac or PC.
- VPS.
- EC2.
- Railway.
- Render background worker.
- Fly.io.
- Docker host.

For hosted deployments, configure environment variables through the host's secret manager instead of uploading `.env`.

## Production Checklist

Before sharing the bot with a wider community:

- Restrict `DISCORD_ALLOWED_GUILD_IDS`.
- Restrict `DISCORD_ALLOWED_CHANNEL_IDS`.
- Keep `CODEX_SANDBOX=read-only` unless you have a safe approval design.
- Rotate the Discord bot token if it was ever exposed.
- Confirm `.env` is ignored by git.
- Run the bot under a dedicated machine user when possible.
- Avoid placing production secrets in `CODEX_WORKDIR`.
- Review Discord bot permissions and remove anything unnecessary.

## Troubleshooting

### `Used disallowed intents`

Enable `Message Content Intent` in the Discord Developer Portal.

If you only want to test login, set:

```env
DISCORD_ENABLE_MESSAGE_CONTENT_INTENT=false
```

### Bot is online but does not answer

Check:

- The bot can see the channel.
- The bot can send messages in the channel.
- The guild ID is included in `DISCORD_ALLOWED_GUILD_IDS`.
- The channel ID is included in `DISCORD_ALLOWED_CHANNEL_IDS`.
- You mentioned the bot or replied to a bot message.
- `Message Content Intent` is enabled both in `.env` and in the Developer Portal.

### Local agent command fails

Check:

```bash
codex --version
```

Or for Claude:

```bash
claude --version
```

Then confirm the machine running the bot has the selected agent installed and authenticated.

### `spawn codex ENOENT` or `spawn claude ENOENT`

The gateway could not find the local CLI command from the Node process.

Fix it by setting an absolute command path:

```bash
command -v codex
```

Then put the result in `.env`:

```env
AGENT_COMMAND=/absolute/path/to/codex
```

For Claude:

```bash
command -v claude
```

```env
AGENT_COMMAND=/absolute/path/to/claude
```

The gateway also attempts to resolve commands through your shell path automatically, but an absolute path is the most reliable option for hosted or background processes.

### Responses time out

Increase:

```env
AGENT_TIMEOUT_MS=180000
```

Also consider making `BOT_SYSTEM_PROMPT` stricter so responses stay shorter.

## Recommended Development Flow

1. Test in one private Discord server.
2. Restrict to one test channel.
3. Keep Codex in read-only mode.
4. Mention the bot with small prompts.
5. Review logs locally.
6. Add permissions or write capabilities only after the safe path is proven.

## Additional Security Ideas

Consider these before using the bot with a real team:

- Per-channel work directories, so each Discord channel maps to a safer project folder.
- Per-user rate limits.
- Audit logs for prompts, user IDs, channel IDs, and agent exit status.
- A manual approval workflow for write-capable modes.
- Separate bot instances for read-only help and write-capable maintenance.
- A dedicated OS user with minimal filesystem permissions.
- Short response limits for public channels.
- Optional `@admin approve` flow before running custom commands.
