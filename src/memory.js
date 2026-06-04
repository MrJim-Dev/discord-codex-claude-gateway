import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

export async function renderMemory(message) {
  if (!config.memoryEnabled) {
    return '(Memory disabled.)';
  }

  const entries = await readMemory(message);

  if (!entries.length) {
    return '(No remembered conversation yet.)';
  }

  return entries
    .map((entry) => {
      const name = entry.name ? `${entry.name} ` : '';
      return `${entry.role.toUpperCase()} ${name}${entry.at}: ${entry.content}`;
    })
    .join('\n');
}

export async function appendMemory(message, entries) {
  if (!config.memoryEnabled || !entries.length) {
    return;
  }

  const existing = await readMemory(message);
  const next = [
    ...existing,
    ...entries.map((entry) => ({
      role: entry.role,
      name: entry.name || '',
      content: truncate(entry.content || ''),
      at: new Date().toISOString(),
    })),
  ].slice(-config.memoryMaxMessages);

  await mkdir(config.memoryDir, { recursive: true });
  await writeFile(memoryPath(message), JSON.stringify(next, null, 2), 'utf8');
}

async function readMemory(message) {
  const text = await readFile(memoryPath(message), 'utf8').catch(() => '');

  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function memoryPath(message) {
  return path.join(config.memoryDir, `${memoryKey(message)}.json`);
}

function memoryKey(message) {
  const scope = config.memoryScope.toLowerCase();

  if (scope === 'user') {
    return safeKey(`user-${message.author.id}`);
  }

  if (scope === 'guild') {
    return safeKey(`guild-${message.guildId || 'dm'}-${message.author.id}`);
  }

  return safeKey(`channel-${message.guildId || 'dm'}-${message.channelId}`);
}

function safeKey(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '-');
}

function truncate(value) {
  const text = String(value).trim();
  const max = 4000;
  return text.length > max ? `${text.slice(0, max)}\n[Memory entry truncated.]` : text;
}
