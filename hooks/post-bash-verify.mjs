#!/usr/bin/env node
// PostToolUse[Bash] + PostToolUseFailure[Bash] 双事件注册
// 按 tool_use_id 分片写入 tmp/<session_id>/<tool_use_id>.json（并发安全）

import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

(async () => {
  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const input = await readStdin();

  let toolUseId = '';
  let command = '';
  let exitCode = 0;
  let stderr = '';

  try {
    const parsed = JSON.parse(input);
    toolUseId = parsed.tool_use_id || `unknown-${Date.now()}`;
    command = parsed.tool_input?.command || '';
    exitCode = parsed.tool_result?.exitCode ?? 0;
    stderr = parsed.tool_result?.stderr || '';
  } catch {
    toolUseId = `unknown-${Date.now()}`;
  }

  // session_id 隔离
  const sessionId = process.env.CLAUDE_SESSION_ID || 'default';

  // 分片写入路径
  const tmpDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId);
  if (!existsSync(tmpDir)) {
    mkdirSync(tmpDir, { recursive: true });
  }

  const shard = {
    tool: 'Bash',
    command,
    exitCode,
    error: exitCode !== 0 ? stderr.slice(0, 500) : null,
    timestamp: new Date().toISOString(),
  };

  writeFileSync(join(tmpDir, `${toolUseId}.json`), JSON.stringify(shard, null, 2), 'utf-8');

  // 非 0 退出码时输出错误摘要
  if (exitCode !== 0 && stderr) {
    const errorSummary = stderr.split('\n').slice(0, 3).join('\n').trim();
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolBatch',
        additionalContext: `[命令失败] exit=${exitCode}: ${errorSummary.slice(0, 200)}`,
      },
    }));
  }
})();
