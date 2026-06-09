#!/usr/bin/env node
// SessionStart：会话启动时恢复上下文，检测项目环境
// 读取 state.yml 恢复工作流状态，注入 additionalContext

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

(async () => {
  await readStdin();
  const statePath = join(process.cwd(), 'docs', 'workflow', 'state.yml');
  if (!existsSync(statePath)) process.exit(0);
  try {
    const content = readFileSync(statePath, 'utf-8');
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: `[工作流状态恢复]\n${content}`,
      },
    }));
  } catch { process.exit(0); }
})();
