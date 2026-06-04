import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from './config.js';

export function shouldCaptureScreenshot(text) {
  if (!config.screenshotEnabled) {
    return false;
  }

  const normalized = String(text || '').toLowerCase();

  return config.screenshotTriggers.some((trigger) => {
    const value = trigger.toLowerCase();
    return value.startsWith('/') ? normalized.startsWith(value) : normalized.includes(value);
  });
}

export async function captureScreenshot() {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'discord-agent-screenshot-'));
  const screenshotPath = path.join(tempDir, `desktop-${Date.now()}.png`);

  try {
    await runScreenshotCommand(screenshotPath);
    const info = await stat(screenshotPath);

    if (!info.size) {
      throw new Error('Screenshot command completed, but produced an empty file.');
    }

    return {
      imagePaths: [screenshotPath],
      promptSection: '- Desktop screenshot: captured from the local machine and attached for visual analysis.',
      cleanup: async () => {
        await rm(tempDir, { recursive: true, force: true }).catch(() => {});
      },
    };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    throw new Error(`Could not capture desktop screenshot. ${error.message}`);
  }
}

function runScreenshotCommand(outputPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(config.screenshotCommand, ['-x', '-t', 'png', outputPath], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    let stderr = '';

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(stderr.trim() || `screencapture exited with code ${code}`));
    });
  });
}
