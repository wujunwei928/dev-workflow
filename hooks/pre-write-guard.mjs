#!/usr/bin/env node
// PreToolUse[Edit|Write|MultiEdit]：敏感文件保护
// 拦截对 .env、密钥文件、凭证文件的写入

import { readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

// 绝对禁止写入的文件模式（deny）
const DENY_PATTERNS = [
  /credentials?\.(json|yml|yaml|xml)$/i,
  /\.(key|pem|p12|pfx|jks|keystore)$/i,
  /\.ssh\//,
  /id_rsa|id_ed25519|id_ecdsa/i,
  /\.gnupg\//,
  /\.kube\/config$/,
];

// 需要确认的文件模式（ask）
const ASK_PATTERNS = [
  /^\.env($|\.)/,
  /\.env\./,
  /^\.env$/,
  /secret[s]?\.(json|yml|yaml)$/i,
  /\.htpasswd$/,
  /\.htaccess$/,
  /config\/(production|staging|prod)\.(json|yml|yaml|toml)$/i,
  /\.npmrc$/,
  /\.pypirc$/,
];

// 检查文件是否在 .gitignore 中
function isInGitIgnore(projectRoot, filePath) {
  const gitignorePath = join(projectRoot, '.gitignore');
  if (!existsSync(gitignorePath)) return false;

  try {
    const content = readFileSync(gitignorePath, 'utf-8');
    const relPath = filePath.replace(new RegExp(`^${projectRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`), '');
    const lines = content.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

    for (const pattern of lines) {
      if (pattern.endsWith('/')) {
        // 目录模式
        if (relPath.includes(pattern)) return true;
      } else if (pattern.startsWith('*')) {
        // 通配符
        const regex = new RegExp(pattern.replace(/\./g, '\\.').replace(/\*/g, '.*'));
        if (regex.test(basename(relPath))) return true;
      } else if (relPath === pattern || relPath.endsWith('/' + pattern)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function checkSensitiveFile(projectRoot, filePath) {
  const fileName = basename(filePath);

  // deny 检查
  for (const pattern of DENY_PATTERNS) {
    if (pattern.test(filePath) || pattern.test(fileName)) {
      return { decision: 'deny', reason: `禁止写入密钥/凭证文件: ${fileName}` };
    }
  }

  // ask 检查（.gitignore 中的 .env 可放行）
  for (const pattern of ASK_PATTERNS) {
    if (pattern.test(filePath) || pattern.test(fileName)) {
      if (isInGitIgnore(projectRoot, filePath)) {
        return { decision: 'allow', reason: '' };
      }
      return { decision: 'ask', reason: `正在修改敏感文件: ${fileName}，请确认` };
    }
  }

  // 检查文件内容中是否包含明显密钥（仅对新文件写入）
  // 这里只能做文件名检测，内容检测留给 post-edit-check

  return { decision: 'allow', reason: '' };
}

(async () => {
  const input = await readStdin();
  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();

  let filePath = '';
  try {
    const parsed = JSON.parse(input);
    filePath = parsed.tool_input?.file_path || parsed.tool_input?.path || '';
  } catch {
    // 无法解析输入，放行
  }

  if (!filePath) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: '' },
    }));
    return;
  }

  const { decision, reason } = checkSensitiveFile(projectRoot, filePath);
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  }));
})();
