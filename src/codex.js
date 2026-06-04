import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { config } from './config.js';

export async function runCodex(prompt) {
  return runAgent(prompt);
}

export async function runAgent(prompt) {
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
  });

  try {
    const stdout = await runProcess(command, args, stdin, config.agentTimeoutMs);
    const output = outputPath ? await readFile(outputPath, 'utf8').catch(() => '') : stdout;
    return output.trim() || `${provider} finished, but did not return a final message.`;
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

function buildAgentCommand({ provider, prompt, promptPath, lastMessagePath }) {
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

  args.push('-');

  return {
    command: config.agentCommand || 'codex',
    args,
    stdin: prompt,
    outputPath: lastMessagePath,
  };
}

function runProcess(command, args, stdin, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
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
      reject(new Error(`Codex timed out after ${timeoutMs}ms.`));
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

      reject(new Error(`Codex exited with code ${code}.\n${stderr || stdout}`.trim()));
    });

    child.stdin.end(stdin);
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
