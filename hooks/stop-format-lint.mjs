#!/usr/bin/env node
// Stop：AI 响应结束后批量执行格式化 + lint + P1 警告收集
// 不执行 P0 门禁（P0 只在阶段转换时跑）

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, extname, relative } from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

// 文件扩展名到语言/工具链的映射
const EXTENSIONS = {
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.go': 'go',
  '.py': 'python',
  '.rs': 'rust',
  '.rb': 'ruby',
  '.java': 'java',
  '.vue': 'vue',
  '.svelte': 'svelte',
  '.css': 'css',
  '.scss': 'css',
  '.html': 'html',
  '.json': 'json',
};

// 格式化文件
function formatFile(filePath, projectRoot) {
  const ext = extname(filePath);
  const lang = EXTENSIONS[ext];
  const results = [];

  try {
    switch (lang) {
      case 'javascript':
      case 'typescript':
      case 'vue':
      case 'css':
      case 'json': {
        // 尝试 prettier
        if (hasPrettier(projectRoot)) {
          try {
            execSync(`npx prettier --write "${filePath}"`, {
              cwd: projectRoot,
              timeout: 10000,
              stdio: 'pipe',
            });
          } catch {
            results.push(`prettier 格式化失败: ${relative(projectRoot, filePath)}`);
          }
        }
        break;
      }
      case 'go': {
        try {
          execSync(`gofmt -w "${filePath}"`, {
            cwd: projectRoot,
            timeout: 10000,
            stdio: 'pipe',
          });
        } catch {
          results.push(`gofmt 格式化失败: ${relative(projectRoot, filePath)}`);
        }
        break;
      }
      case 'python': {
        if (hasCommand('ruff')) {
          try {
            execSync(`ruff format "${filePath}"`, {
              cwd: projectRoot,
              timeout: 10000,
              stdio: 'pipe',
            });
          } catch {
            results.push(`ruff format 失败: ${relative(projectRoot, filePath)}`);
          }
        }
        break;
      }
      case 'rust': {
        try {
          execSync(`rustfmt "${filePath}"`, {
            cwd: projectRoot,
            timeout: 10000,
            stdio: 'pipe',
          });
        } catch {
          // rustfmt 可能不存在
        }
        break;
      }
    }
  } catch {
    // 格式化失败不阻断
  }

  return results;
}

// Lint 文件
function lintFile(filePath, projectRoot) {
  const ext = extname(filePath);
  const lang = EXTENSIONS[ext];
  const warnings = [];

  try {
    switch (lang) {
      case 'javascript':
      case 'typescript': {
        if (hasEslint(projectRoot)) {
          try {
            execSync(`npx eslint --no-error-on-unmatched-pattern "${filePath}"`, {
              cwd: projectRoot,
              timeout: 15000,
              stdio: 'pipe',
            });
          } catch (e) {
            const output = e.stdout?.toString() || '';
            if (output.trim()) {
              warnings.push(...parseLintOutput(output, relative(projectRoot, filePath)));
            }
          }
        }
        break;
      }
      case 'go': {
        if (hasCommand('golangci-lint')) {
          try {
            execSync(`golangci-lint run "${relative(projectRoot, filePath)}"`, {
              cwd: projectRoot,
              timeout: 15000,
              stdio: 'pipe',
            });
          } catch (e) {
            const output = e.stdout?.toString() || '';
            if (output.trim()) {
              warnings.push(...parseLintOutput(output, relative(projectRoot, filePath)));
            }
          }
        }
        break;
      }
      case 'python': {
        if (hasCommand('ruff')) {
          try {
            execSync(`ruff check "${filePath}"`, {
              cwd: projectRoot,
              timeout: 15000,
              stdio: 'pipe',
            });
          } catch (e) {
            const output = e.stdout?.toString() || '';
            if (output.trim()) {
              warnings.push(...parseLintOutput(output, relative(projectRoot, filePath)));
            }
          }
        }
        break;
      }
    }
  } catch {
    // lint 失败不阻断
  }

  return warnings;
}

// 残留检测（P1 软警告）
function checkResiduals(filePath) {
  const ext = extname(filePath);
  const lang = EXTENSIONS[ext];
  if (!lang) return [];

  // 只检查代码文件
  const codeExts = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte'];
  if (!codeExts.includes(ext)) return [];

  const warnings = [];
  try {
    const content = readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;

      if (/console\.(log|debug|warn)\s*\(/.test(line)) {
        warnings.push({ line: lineNum, type: '残留', message: 'console.log/debug/warn 调试语句' });
      }
      if (/^\s*debugger\s*;?\s*$/.test(line)) {
        warnings.push({ line: lineNum, type: '残留', message: 'debugger 断点' });
      }
      // 硬编码密钥检测
      if (/(?:password|secret|token|api_key|apikey)\s*[:=]\s*['"][^'"]{8,}['"]/i.test(line)) {
        warnings.push({ line: lineNum, type: '安全', message: '可能包含硬编码密钥/密码' });
      }
    }
  } catch {
    // 读取失败跳过
  }

  return warnings;
}

// 解析 lint 输出为警告列表
function parseLintOutput(output, filePath) {
  return output.split('\n')
    .filter((l) => l.trim())
    .slice(0, 10) // 最多 10 条
    .map((l) => ({ type: 'lint', message: l.trim() }));
}

function hasPrettier(projectRoot) {
  return existsSync(join(projectRoot, 'node_modules', '.bin', 'prettier'))
    || existsSync(join(projectRoot, '.prettierrc'))
    || existsSync(join(projectRoot, '.prettierrc.json'))
    || existsSync(join(projectRoot, 'prettier.config.js'));
}

function hasEslint(projectRoot) {
  return existsSync(join(projectRoot, 'node_modules', '.bin', 'eslint'))
    || existsSync(join(projectRoot, '.eslintrc'))
    || existsSync(join(projectRoot, '.eslintrc.json'))
    || existsSync(join(projectRoot, 'eslint.config.js'));
}

function hasCommand(cmd) {
  try {
    execSync(`which ${cmd} 2>/dev/null`, { timeout: 3000, stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

// 写入 P1 警告到 warnings/<stage>-warnings.yml
function saveWarnings(projectRoot, stage, warnings) {
  if (!warnings.length) return;

  const warningsDir = join(projectRoot, 'docs', 'workflow', 'warnings');
  if (!existsSync(warningsDir)) {
    mkdirSync(warningsDir, { recursive: true });
  }

  const filePath = join(warningsDir, `${stage}-warnings.yml`);
  const existing = existsSync(filePath) ? readFileSync(filePath, 'utf-8') : '';
  const timestamp = new Date().toISOString();

  const newWarnings = warnings
    .map((w) => `- ${w.type}: ${w.message}`)
    .join('\n');

  const content = existing
    ? `${existing}\n# [${timestamp}]\n${newWarnings}\n`
    : `# P1 警告 - ${stage} 阶段\n# [${timestamp}]\n${newWarnings}\n`;

  writeFileSync(filePath, content, 'utf-8');
}

function readEditedFiles(projectRoot, input) {
  const sessionId = process.env.CLAUDE_SESSION_ID || 'default';
  const indexPath = join(projectRoot, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId, 'edited-files.json');

  let files = [];
  try {
    const parsed = JSON.parse(input || '{}');
    if (Array.isArray(parsed.edited_files)) files = parsed.edited_files;
  } catch {
    // Ignore malformed hook payloads; fall back to the structured index.
  }

  if (!files.length && existsSync(indexPath)) {
    try {
      const indexed = JSON.parse(readFileSync(indexPath, 'utf-8'));
      if (Array.isArray(indexed)) files = indexed;
    } catch {
      files = [];
    }
  }

  try {
    if (existsSync(indexPath)) rmSync(indexPath, { force: true });
  } catch {
    // Stale indexes are harmless; leave cleanup to later runs.
  }

  return [...new Set(files)].filter((file) => typeof file === 'string' && existsSync(file));
}

(async () => {
  const input = await readStdin();
  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();

  let editedFiles = readEditedFiles(projectRoot, input);

  if (!editedFiles.length) process.exit(0);

  // 检查是否为 workflow 项目
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');
  let stage = null;
  if (existsSync(statePath)) {
    try {
      const { readState } = await import(join(__dirname, 'lib', 'state.mjs'));
      const state = readState(projectRoot);
      stage = state?.current_stage;
    } catch {
      // state 读取失败不影响格式化
    }
  }

  const allWarnings = [];
  const formatErrors = [];

  for (const file of editedFiles) {
    if (!existsSync(file)) continue;
    const ext = extname(file);
    if (!EXTENSIONS[ext]) continue;

    // 格式化
    const fmtResults = formatFile(file, projectRoot);
    formatErrors.push(...fmtResults);

    // Lint
    const lintWarnings = lintFile(file, projectRoot);
    allWarnings.push(...lintWarnings);

    // 残留检测
    const residuals = checkResiduals(file);
    for (const r of residuals) {
      allWarnings.push({
        type: r.type,
        message: `${relative(projectRoot, file)}:${r.line} — ${r.message}`,
      });
    }
  }

  // 保存 P1 警告
  if (stage && allWarnings.length) {
    saveWarnings(projectRoot, stage, allWarnings);
  }

  // 输出摘要
  const total = allWarnings.length + formatErrors.length;
  if (total > 0) {
    const parts = [];
    if (formatErrors.length) parts.push(`${formatErrors.length} 个格式化问题`);
    if (allWarnings.length) parts.push(`${allWarnings.length} 个 lint/残留警告`);

    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'Stop',
        additionalContext: `[dev-workflow 质量检查] ${parts.join('，')}`,
      },
    }));
  }
})();
