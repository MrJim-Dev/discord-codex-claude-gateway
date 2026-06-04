import { assertConfig, config } from './config.js';
import { createDiscordClient } from './discord.js';

assertConfig();

const client = createDiscordClient();

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

await client.login(config.discordToken);

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down Discord gateway.`);
  await client.destroy();
  process.exit(0);
}
