import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from './config.js';

export async function collectAttachments(message) {
  const empty = {
    imagePaths: [],
    promptSection: '',
    cleanup: async () => {},
  };

  if (!config.attachmentsEnabled || !message.attachments?.size) {
    return empty;
  }

  const tempDir = await mkdtemp(path.join(tmpdir(), 'discord-agent-attachments-'));
  const imagePaths = [];
  const notes = [];

  try {
    for (const attachment of message.attachments.values()) {
      const contentType = normalizeContentType(attachment.contentType);
      const name = attachment.name || 'attachment';

      if (!isAllowedType(contentType)) {
        notes.push(`- ${name}: skipped because content type is not allowed (${contentType || 'unknown'}).`);
        continue;
      }

      if (attachment.size > config.attachmentMaxBytes) {
        notes.push(`- ${name}: skipped because it is larger than ${config.attachmentMaxBytes} bytes.`);
        continue;
      }

      const filePath = path.join(tempDir, safeFileName(name));
      const data = await downloadAttachment(attachment.url);
      await writeFile(filePath, data);

      if (contentType.startsWith('image/')) {
        imagePaths.push(filePath);
        notes.push(`- ${name}: image attached for visual analysis.`);
        continue;
      }

      if (isTextType(contentType)) {
        const text = await readFile(filePath, 'utf8').catch(() => '');
        const clipped = text.slice(0, config.attachmentTextMaxChars);
        const suffix = text.length > clipped.length ? '\n[Attachment text truncated.]' : '';
        notes.push(`- ${name}:\n${clipped}${suffix}`);
        continue;
      }

      notes.push(`- ${name}: downloaded but not included in prompt.`);
    }

    return {
      imagePaths,
      promptSection: notes.join('\n\n') || '(No usable attachments.)',
      cleanup: async () => {
        await rm(tempDir, { recursive: true, force: true }).catch(() => {});
      },
    };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

function normalizeContentType(contentType) {
  return String(contentType || '').split(';')[0].trim().toLowerCase();
}

function isAllowedType(contentType) {
  return config.attachmentAllowedTypes.includes(contentType);
}

function isTextType(contentType) {
  return contentType.startsWith('text/') || contentType === 'application/json' || contentType === 'application/log';
}

async function downloadAttachment(url) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Could not download attachment: ${response.status} ${response.statusText}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

function safeFileName(name) {
  return String(name)
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120) || 'attachment';
}
