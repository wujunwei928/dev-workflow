#!/usr/bin/env node
// SessionStart：会话启动时恢复上下文，检测项目环境
// 读取 state.yml + learnings/<stage>.md，注入 additionalContext

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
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

(async () => {
  const projectRoot = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');

  if (!existsSync(statePath)) process.exit(0);

  try {
    // 动态导入 lib 模块
    const { readState, getStageSummary } = await import(join(__dirname, 'lib', 'state.mjs'));
    const { detectProject } = await import(join(__dirname, 'lib', 'project-detect.mjs'));

    const state = readState(projectRoot);
    if (!state) process.exit(0);

    const summary = getStageSummary(projectRoot);
    const stage = state.current_stage;

    // 构建上下文摘要
    const lines = ['[dev-workflow 工作流状态恢复]'];
    lines.push(`当前阶段: ${stage} (${summary.stages[stage]})`);
    lines.push(`项目类型: ${state.project_type}`);

    if (state.tech_stack?.language) {
      const ts = state.tech_stack;
      lines.push(`技术栈: ${ts.language} / ${ts.framework} / ${ts.package_manager}`);
    }

    // 阶段进度
    const progress = Object.entries(summary.stages)
      .map(([s, st]) => {
        const icon = st === 'completed' ? '✓' : st === 'in_progress' ? '→' : st === 'failed' ? '✗' : '○';
        return `${icon} ${s}`;
      })
      .join(' ');
    lines.push(`阶段进度: ${progress}`);

    // 读取当前阶段 learnings（仅自然语言摘要）
    const learningsPath = join(projectRoot, 'docs', 'workflow', 'learnings', `${stage}.md`);
    if (existsSync(learningsPath)) {
      const learnings = readFileSync(learningsPath, 'utf-8').trim();
      if (learnings) {
        lines.push('');
        lines.push(`[${stage} 阶段学习记录]`);
        lines.push(learnings);
      }
    }

    // 环境检测（仅在没有 tech_stack 信息时执行）
    if (!state.tech_stack?.language) {
      try {
        const detection = detectProject(projectRoot);
        if (detection.language) {
          lines.push('');
          lines.push(`[环境检测] ${detection.language} / ${detection.framework} / ${detection.projectType}`);
        }
      } catch {
        // 检测失败不影响启动
      }
    }

    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: lines.join('\n'),
      },
    }));
  } catch {
    process.exit(0);
  }
})();
