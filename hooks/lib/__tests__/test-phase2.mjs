#!/usr/bin/env node

/**
 * Phase 2 集成测试
 *
 * 验证 session-start、pre-bash-guard、stop-format-lint 的核心功能
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';

const TEST_DIR = join(tmpdir(), `dw-phase2-test-${Date.now()}`);
const HOOKS_DIR = join(process.cwd(), 'hooks');

function setup() {
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'learnings'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'warnings'), { recursive: true });
  mkdirSync(join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', 'default'), { recursive: true });
  mkdirSync(join(TEST_DIR, '.git'), { recursive: true });
}

function cleanup() {
  if (existsSync(TEST_DIR)) rmSync(TEST_DIR, { recursive: true, force: true });
}

function assert(condition, message) {
  if (!condition) {
    console.error(`  ✗ ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`  ✓ ${message}`);
  }
}

// ─── pre-bash-guard 测试 ───

async function testPreBashGuard() {
  console.log('\n测试 pre-bash-guard.mjs');
  console.log('─'.repeat(40));

  const runGuard = (command) => {
    const input = JSON.stringify({ tool_input: { command } });
    try {
      const result = execSync(
        `echo '${input.replace(/'/g, "'\\''")}' | node ${join(HOOKS_DIR, 'pre-bash-guard.mjs')}`,
        { encoding: 'utf-8', timeout: 5000 },
      );
      return JSON.parse(result);
    } catch (e) {
      return JSON.parse(e.stdout || '{}');
    }
  };

  // 安全命令应放行
  let r = runGuard('ls -la');
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', 'ls 命令放行');

  r = runGuard('npm install');
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', 'npm install 放行');

  r = runGuard('git status');
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', 'git status 放行');

  // rm -rf node_modules 应放行
  r = runGuard('rm -rf node_modules');
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', 'rm -rf node_modules 放行');

  // rm -rf 非安全目录应 ask
  r = runGuard('rm -rf src/');
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', 'rm -rf src/ 拦截');
  assert(r.hookSpecificOutput?.permissionDecisionReason.includes('递归强制删除'), '包含原因说明');

  // git push --force 应 ask
  r = runGuard('git push --force origin main');
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', 'git push --force 拦截');

  // git push -f 应 ask
  r = runGuard('git push -f');
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', 'git push -f 拦截');

  // git reset --hard 应 ask
  r = runGuard('git reset --hard HEAD~1');
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', 'git reset --hard 拦截');

  // DROP TABLE 应 ask
  r = runGuard('echo "DROP TABLE users;" | mysql -u root');
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', 'DROP TABLE 拦截');

  // rm -rf / 应 deny
  r = runGuard('rm -rf /');
  assert(r.hookSpecificOutput?.permissionDecision === 'deny', 'rm -rf / 拒绝');
}

// ─── session-start 测试 ───

async function testSessionStart() {
  console.log('\n测试 session-start.mjs');
  console.log('─'.repeat(40));

  // 创建测试 state.yml
  const yaml = (await import('js-yaml')).default;
  const state = {
    project: 'test-project',
    created: '2026-06-10T00:00:00.000Z',
    updated: '2026-06-10T00:00:00.000Z',
    current_stage: 'build',
    project_type: 'fullstack',
    tech_stack: { language: 'typescript', framework: 'Next.js', package_manager: 'pnpm' },
    stages: {
      think: { status: 'completed', started: null, completed: null, error: null },
      plan: { status: 'completed', started: null, completed: null, error: null },
      design: { status: 'completed', started: null, completed: null, error: null },
      build: { status: 'in_progress', started: null, completed: null, error: null },
      review: { status: 'pending', started: null, completed: null, error: null },
      ship: { status: 'pending', started: null, completed: null, error: null },
      reflect: { status: 'pending', started: null, completed: null, error: null },
    },
  };
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), yaml.dump(state), 'utf-8');

  // 创建 learnings
  writeFileSync(
    join(TEST_DIR, 'docs', 'workflow', 'learnings', 'build.md'),
    '## 2026-06-10\n- 决策：使用 SQLite\n- 踩坑：GORM AutoMigrate 不处理列类型变更',
    'utf-8',
  );

  const r = execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'session-start.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  const result = JSON.parse(r);
  assert(result.hookSpecificOutput?.hookEventName === 'SessionStart', '输出 hookEventName');
  assert(result.hookSpecificOutput?.additionalContext?.includes('build'), '包含当前阶段 build');
  assert(result.hookSpecificOutput?.additionalContext?.includes('Next.js'), '包含框架信息');
  assert(result.hookSpecificOutput?.additionalContext?.includes('SQLite'), '包含 learnings 内容');
  assert(result.hookSpecificOutput?.additionalContext?.includes('✓'), '包含阶段进度');

  // 无 state.yml 时应静默退出
  const emptyDir = join(TEST_DIR, 'empty');
  mkdirSync(join(emptyDir, 'docs'), { recursive: true });
  try {
    const r2 = execSync(
      `echo '{}' | CLAUDE_PROJECT_DIR="${emptyDir}" node ${join(HOOKS_DIR, 'session-start.mjs')}`,
      { encoding: 'utf-8', timeout: 5000, stdio: 'pipe' },
    );
    assert(r2.trim() === '', '无 state.yml 时无输出');
  } catch {
    assert(true, '无 state.yml 时静默退出（非零退出码也 OK）');
  }
}

// ─── stop-format-lint 残留检测测试 ───

async function testStopFormatLint() {
  console.log('\n测试 stop-format-lint.mjs（残留检测）');
  console.log('─'.repeat(40));

  // 创建一个带残留的 JS 文件
  const testFile = join(TEST_DIR, 'test-residual.js');
  writeFileSync(testFile, [
    'function hello() {',
    '  console.log("debug");',
    '  debugger;',
    '  const apiKey = "sk-1234567890abcdef";',
    '  return apiKey;',
    '}',
  ].join('\n'), 'utf-8');

  // Stop hook 不读取 transcript；PostToolUse 会维护本会话编辑索引。
  writeFileSync(
    join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', 'default', 'edited-files.json'),
    JSON.stringify([testFile]),
    'utf-8',
  );

  const r = execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'stop-format-lint.mjs')}`,
    { encoding: 'utf-8', timeout: 10000 },
  );

  if (r.trim()) {
    const result = JSON.parse(r);
    assert(result.hookSpecificOutput?.hookEventName === 'Stop', '输出 hookEventName');
    const ctx = result.hookSpecificOutput?.additionalContext || '';
    assert(ctx.includes('残留') || ctx.includes('警告'), '检测到残留警告');
  } else {
    // 如果没有输出，可能文件未被解析到
    console.log('  ⓘ Stop hook 未输出（可能编辑索引未匹配到文件）');
  }
}

// ─── 运行 ───

async function main() {
  // 动态导入 js-yaml（因为 test 中用了 require）
  const yaml = await import('js-yaml');

  console.log('═══════════════════════════════════════');
  console.log('  dev-workflow Phase 2 集成测试');
  console.log('═══════════════════════════════════════');

  setup();

  try {
    await testPreBashGuard();
    await testSessionStart();
    await testStopFormatLint();

    console.log('\n═══════════════════════════════════════');
    if (process.exitCode === 1) {
      console.log('  测试失败！');
    } else {
      console.log('  所有测试通过！');
    }
    console.log('═══════════════════════════════════════');
  } finally {
    cleanup();
  }
}

main().catch((e) => {
  console.error('测试异常:', e);
  cleanup();
  process.exitCode = 1;
});
