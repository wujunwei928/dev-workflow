#!/usr/bin/env node
// SessionEnd：会话结束时记录轻量元数据
// 约束：必须在 10s 内完成，不做复杂操作，不调 LLM（D21）

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { load as yamlLoad, dump as yamlDump } from './lib/yaml.mjs';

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
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');

  if (!existsSync(statePath)) process.exit(0);

  try {
    const state = yamlLoad(readFileSync(statePath, 'utf-8'));
    if (!state) process.exit(0);

    const stage = state.current_stage;
    const learningsDir = join(projectRoot, 'docs', 'workflow', 'learnings');
    if (!existsSync(learningsDir)) mkdirSync(learningsDir, { recursive: true });

    // 轻量级元数据
    const meta = {
      stage,
      session_end: new Date().toISOString(),
      project_type: state.project_type,
      tech_stack: state.tech_stack,
      stage_status: {},
    };

    // 各阶段状态摘要
    if (state.stages) {
      for (const [name, info] of Object.entries(state.stages)) {
        if (info.status !== 'pending') {
          meta.stage_status[name] = info.status;
        }
      }
    }

    // 错误记录（如有）
    const errors = [];
    if (state.stages) {
      for (const [name, info] of Object.entries(state.stages)) {
        if (info.error) {
          errors.push({ stage: name, error: info.error });
        }
      }
    }
    if (errors.length) meta.errors = errors;

    // 写入元数据（覆盖模式，每次会话结束时刷新）
    const metaPath = join(learningsDir, `${stage}.meta.yml`);
    writeFileSync(metaPath, yamlDump(meta), 'utf-8');
  } catch {
    // 元数据记录失败不影响会话结束
  }

  process.exit(0);
})();
