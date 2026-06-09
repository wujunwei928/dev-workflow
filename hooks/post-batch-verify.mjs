#!/usr/bin/env node
// PostToolBatch：批量工具调用后汇总验证
// 合并 tmp/<session_id>/ 下所有分片，更新 state.yml error 字段，清理分片

import { readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const readStdin = () => new Promise((r) => {
  let d = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (c) => { d += c; });
  process.stdin.on('end', () => r(d));
});

(async () => {
  await readStdin();

  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const sessionId = process.env.CLAUDE_SESSION_ID || 'default';
  const tmpDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId);

  if (!existsSync(tmpDir)) process.exit(0);

  // 读取所有分片
  const shards = [];
  try {
    const files = readdirSync(tmpDir).filter(f => f.endsWith('.json'));
    for (const file of files) {
      try {
        const shard = JSON.parse(readFileSync(join(tmpDir, file), 'utf-8'));
        shards.push(shard);
      } catch {
        // 损坏的分片跳过
      }
    }
  } catch {
    process.exit(0);
  }

  if (!shards.length) process.exit(0);

  // 筛选失败的命令
  const failures = shards.filter(s => s.error !== null);
  const successes = shards.filter(s => s.error === null);
  const errorCount = failures.length;
  const successCount = successes.length;

  // 构建/编译命令关键词（只有这些失败才写入 state error）
  const BUILD_KEYWORDS = /\b(build|compile|tsc|typecheck|type-check|make|cargo|go build|go test|npm run build|npm test|pytest|ruff)\b/i;

  // 更新 state.yml（单次写入，避免并发覆盖）
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');
  if (existsSync(statePath)) {
    try {
      const { readState, writeState } = await import(join(__dirname, 'lib', 'state.mjs'));
      const state = readState(projectRoot);
      if (state) {
        const stage = state.current_stage;

        // 成功的构建命令清除之前的 error
        const buildSuccess = successes.find(s => BUILD_KEYWORDS.test(s.command || ''));
        if (buildSuccess && state.stages[stage]?.error) {
          state.stages[stage].error = null;
        }

        // 只有构建相关的失败才写入 error
        if (errorCount > 0) {
          const buildFailure = failures.find(f => BUILD_KEYWORDS.test(f.command || ''));
          if (buildFailure) {
            const errorSummary = buildFailure.command
              ? `${buildFailure.command.slice(0, 100)} (exit=${buildFailure.exitCode})`
              : `构建失败 exit=${buildFailure.exitCode}`;
            if (state.stages[stage]) {
              state.stages[stage].error = errorSummary;
            }
          }
        }

        writeState(projectRoot, state);
      }
    } catch {
      // state 更新失败不阻断
    }
  }

  // 清理分片
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // 清理失败不影响结果
  }

  // 输出汇总
  if (errorCount > 0) {
    const errorDetails = failures
      .slice(0, 5) // 最多 5 条
      .map(f => `${f.command?.slice(0, 60) || '?'} → exit=${f.exitCode}`)
      .join('; ');

    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PostToolBatch',
        additionalContext: `[批量验证] ${successCount} 成功 / ${errorCount} 失败 — ${errorDetails}`,
      },
    }));
  }
})();
