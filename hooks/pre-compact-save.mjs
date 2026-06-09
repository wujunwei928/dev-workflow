#!/usr/bin/env node
// PreCompact：上下文压缩前保存结构化状态快照
// 不读 transcript、不调 LLM（D21 约束），只做轻量级文件 I/O

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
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
    // 读取当前 state
    const state = yamlLoad(readFileSync(statePath, 'utf-8'));
    if (!state) process.exit(0);

    const stage = state.current_stage;
    const learningsDir = join(projectRoot, 'docs', 'workflow', 'learnings');
    if (!existsSync(learningsDir)) mkdirSync(learningsDir, { recursive: true });

    // 构建快照
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const snapshot = {
      timestamp: new Date().toISOString(),
      stage,
      state: {
        project: state.project,
        current_stage: stage,
        project_type: state.project_type,
        tech_stack: state.tech_stack,
        stage_status: {},
      },
      artifacts: [],
    };

    // 记录各阶段状态
    if (state.stages) {
      for (const [name, info] of Object.entries(state.stages)) {
        snapshot.state.stage_status[name] = {
          status: info.status,
          error: info.error,
        };
      }
    }

    // 记录产出文件路径
    const stageFiles = ['01-think.md', '02-plan.md', '03-design.md', '04-build.md', '05-review.md', '06-ship.md', '07-reflect.md'];
    for (const file of stageFiles) {
      const filePath = join(projectRoot, 'docs', 'workflow', file);
      if (existsSync(filePath) && readFileSync(filePath, 'utf-8').trim()) {
        snapshot.artifacts.push(file);
      }
    }

    // 记录 warnings（如有）
    const warningsPath = join(projectRoot, 'docs', 'workflow', 'warnings', `${stage}-warnings.yml`);
    if (existsSync(warningsPath)) {
      snapshot.warnings_file = `warnings/${stage}-warnings.yml`;
    }

    // 写入快照（纯结构化数据，无自然语言生成）
    const snapshotPath = join(learningsDir, `${stage}-${timestamp}.md`);
    const content = `# ${stage} 状态快照\n\n> 自动生成于 ${new Date().toISOString()}\n\n\`\`\`yaml\n${yamlDump(snapshot)}\`\`\`\n`;
    writeFileSync(snapshotPath, content, 'utf-8');
  } catch {
    // 快照失败不影响压缩
  }

  process.exit(0);
})();
