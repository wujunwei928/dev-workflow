#!/usr/bin/env node
// PostToolUse[Edit|Write|MultiEdit]：文件残留检测（P1 软警告）
// 检测 console.log、debugger、TODO、硬编码密钥等

import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

// 只检查代码文件
const CODE_EXTS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.vue', '.svelte', '.py', '.go', '.rs', '.java', '.rb']);

// 残留检测规则
const RESIDUAL_RULES = [
  { pattern: /console\.(log|debug|warn)\s*\(/g, label: 'console 调试语句', severity: 'info' },
  { pattern: /console\.(error|info)\s*\(/g, label: 'console.error/info', severity: 'low' },
  { pattern: /^\s*debugger\s*;?\s*$/gm, label: 'debugger 断点', severity: 'warn' },
  { pattern: /\bTODO\b/g, label: 'TODO 注释', severity: 'info' },
  { pattern: /\bFIXME\b/g, label: 'FIXME 注释', severity: 'info' },
  { pattern: /\bHACK\b/g, label: 'HACK 注释', severity: 'info' },
  { pattern: /(?:password|secret|api_key|apikey|token)\s*[:=]\s*['"][^'"]{8,}['"]/gi, label: '硬编码密钥/密码', severity: 'warn' },
  { pattern: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, label: '硬编码 IP 地址', severity: 'info' },
  { pattern: /<<<<<<</g, label: '合并冲突标记', severity: 'warn' },
];

function recordEditedFile(projectRoot, filePath) {
  const sessionId = process.env.CLAUDE_SESSION_ID || 'default';
  const tmpDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId);
  if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true });

  const indexPath = join(tmpDir, 'edited-files.json');
  let files = [];
  try {
    files = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf-8')) : [];
    if (!Array.isArray(files)) files = [];
  } catch {
    files = [];
  }

  if (!files.includes(filePath)) {
    files.push(filePath);
    writeFileSync(indexPath, JSON.stringify(files, null, 2), 'utf-8');
  }
}

(async () => {
  const input = await readStdin();
  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();

  // 解析被编辑的文件路径
  let filePath = '';
  let fileContent = '';
  try {
    const parsed = JSON.parse(input);
    filePath = parsed.tool_input?.file_path || parsed.tool_input?.path || '';
    if (filePath && existsSync(filePath)) {
      fileContent = readFileSync(filePath, 'utf-8');
    }
  } catch {
    process.exit(0);
  }

  if (!filePath || !fileContent) process.exit(0);
  // Track every edited file here; Stop decides which extensions it can format or lint.
  recordEditedFile(projectRoot, filePath);

  const ext = extname(filePath);
  if (!CODE_EXTS.has(ext)) process.exit(0);

  // 执行残留检测
  const warnings = [];
  for (const rule of RESIDUAL_RULES) {
    const matches = [...fileContent.matchAll(rule.pattern)];
    if (matches.length > 0) {
      // 取前 3 个匹配的行号
      const lines = matches.slice(0, 3).map((m) => {
        const lineNum = fileContent.substring(0, m.index).split('\n').length;
        return lineNum;
      });
      warnings.push({
        type: rule.severity === 'warn' ? '残留警告' : '残留提示',
        rule: rule.label,
        lines,
        count: matches.length,
      });
    }
  }

  if (!warnings.length) process.exit(0);

  // 写入 Hook P1 警告
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');
  if (existsSync(statePath)) {
    try {
      const { load: yamlLoad } = await import(join(__dirname, 'lib', 'yaml.mjs'));
      const state = yamlLoad(readFileSync(statePath, 'utf-8'));
      const stage = state?.current_stage;
      if (stage) {
        const warningsDir = join(projectRoot, 'docs', 'workflow', 'warnings');
        if (!existsSync(warningsDir)) mkdirSync(warningsDir, { recursive: true });
        const warnPath = join(warningsDir, `${stage}-warnings.yml`);
        const existing = existsSync(warnPath) ? readFileSync(warnPath, 'utf-8') : '';
        const newEntries = warnings
          .map(w => `- ${w.type}: ${relative(projectRoot, filePath)} L${w.lines.join(',')} — ${w.rule} (${w.count}处)`)
          .join('\n');
        writeFileSync(warnPath, `${existing}\n# [${new Date().toISOString()}]\n${newEntries}\n`, 'utf-8');
      }
    } catch {
      // 警告写入失败不影响编辑操作
    }
  }

  // 输出警告摘要
  const summary = warnings
    .filter(w => w.type === '残留警告')
    .map(w => `${w.rule} ×${w.count} @L${w.lines[0]}`)
    .join('; ');

  if (summary) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: `[残留检测] ${relative(projectRoot, filePath)}: ${summary}`,
      },
    }));
  }
})();
