import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from './config.js';

export async function runCodex(prompt, options = {}) {
  return runAgent(prompt, options);
}

export async function runAgent(prompt, options = {}) {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'discord-codex-'));
  const lastMessagePath = path.join(tempDir, 'last-message.txt');
  const promptPath = path.join(tempDir, 'prompt.txt');
  await writeFile(promptPath, prompt, 'utf8');

  const provider = config.agentProvider.toLowerCase();

  const { command, args, stdin, outputPath } = buildAgentCommand({
    provider,
    prompt,
    promptPath,
    lastMessagePath,
    images: options.images || [],
  });

  try {
    const stdout = await runProcess(command, args, stdin, config.agentTimeoutMs);
    const output = outputPath ? await readFile(outputPath, 'utf8').catch(() => '') : stdout;
    return output.trim() || `${provider} finished, but did not return a final message.`;
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

function buildAgentCommand({ provider, prompt, promptPath, lastMessagePath, images }) {
  if (config.agentArgsTemplate) {
    const usesPromptArgument = config.agentArgsTemplate.includes('{prompt}');
    const usesLastMessageFile = config.agentArgsTemplate.includes('{lastMessageFile}');
    const rendered = renderTemplate(config.agentArgsTemplate, {
      approval: config.agentApproval,
      lastMessageFile: lastMessagePath,
      model: config.agentModel,
      prompt,
      promptFile: promptPath,
      sandbox: config.agentSandbox,
      workdir: config.agentWorkdir,
    });

    return {
      command: config.agentCommand || defaultCommand(provider),
      args: splitArgs(rendered),
      stdin: usesPromptArgument ? '' : prompt,
      outputPath: usesLastMessageFile ? lastMessagePath : '',
    };
  }

  if (provider === 'claude') {
    const args = ['--print', '--output-format', 'text'];

    if (config.agentModel) {
      args.push('--model', config.agentModel);
    }

    args.push(prompt);

    return {
      command: config.agentCommand || 'claude',
      args,
      stdin: '',
      outputPath: '',
    };
  }

  const args = [
    'exec',
    '--skip-git-repo-check',
    '--sandbox',
    config.agentSandbox,
    '--cd',
    config.agentWorkdir,
    '--output-last-message',
    lastMessagePath,
  ];

  if (config.agentApproval) {
    args.push('--config', `approval_policy="${config.agentApproval}"`);
  }

  if (config.agentModel) {
    args.push('--model', config.agentModel);
  }

  for (const image of images) {
    args.push('--image', image);
  }

  args.push('-');

  return {
    command: config.agentCommand || 'codex',
    args,
    stdin: prompt,
    outputPath: lastMessagePath,
  };
}

async function runProcess(command, args, stdin, timeoutMs) {
  const resolvedCommand = await resolveCommand(command);

  return new Promise((resolve, reject) => {
    const child = spawn(resolvedCommand, args, {
      cwd: config.agentWorkdir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stderr = '';
    let stdout = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) {
        return;
      }

      finished = true;
      child.kill('SIGTERM');
      reject(new Error(`Local agent timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timer);
      if (error.code === 'ENOENT') {
        reject(new Error(`Local agent command was not found: ${command}. Set AGENT_COMMAND to an absolute path or make sure it is available in your shell PATH.`));
        return;
      }

      reject(error);
    });

    child.on('close', (code) => {
      if (finished) {
        return;
      }

      finished = true;
      clearTimeout(timer);

      if (code === 0) {
        resolve(stdout);
        return;
      }

      reject(new Error(`Local agent exited with code ${code}.\n${stderr || stdout}`.trim()));
    });

    child.stdin.end(stdin);
  });
}

async function resolveCommand(command) {
  if (!command || command.includes('/')) {
    return command;
  }

  const resolved = await runShellPathLookup(command).catch(() => '');
  return resolved || command;
}

function runShellPathLookup(command) {
  return new Promise((resolve, reject) => {
    const child = spawn('/bin/zsh', ['-lc', `command -v ${shellQuote(command)}`], {
      cwd: config.agentWorkdir,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', reject);

    child.on('close', (code) => {
      if (code === 0 && stdout.trim()) {
        resolve(stdout.trim().split('\n')[0]);
        return;
      }

      reject(new Error(stderr || `Unable to resolve ${command}`));
    });
  });
}

function defaultCommand(provider) {
  if (provider === 'claude') {
    return 'claude';
  }

  return 'codex';
}

function renderTemplate(template, values) {
  return template.replace(/\{([a-zA-Z]+)\}/g, (match, key) => {
    if (!(key in values)) {
      return match;
    }

    return shellQuote(String(values[key]));
  });
}

function shellQuote(value) {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function splitArgs(input) {
  const args = [];
  let current = '';
  let quote = '';
  let escaped = false;

  for (const char of input.trim()) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (char === quote) {
        quote = '';
      } else {
        current += char;
      }

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current) {
        args.push(current);
        current = '';
      }

      continue;
    }

    current += char;
  }

  if (current) {
    args.push(current);
  }

  return args;
}
