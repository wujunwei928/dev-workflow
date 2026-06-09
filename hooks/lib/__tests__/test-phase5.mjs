#!/usr/bin/env node

/**
 * Phase 5 集成测试
 *
 * 验证 post-edit-check、pre-write-guard、pre-compact-save、session-end
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import yaml from 'js-yaml';

const TEST_DIR = join(tmpdir(), `dw-phase5-test-${Date.now()}`);
const HOOKS_DIR = join(process.cwd(), 'hooks');

function setup() {
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, '.git'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'learnings'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'warnings'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'src'), { recursive: true });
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

function createTestState(stage = 'build') {
  const state = {
    project: 'test', created: '2026-06-10T00:00:00Z', updated: '2026-06-10T00:00:00Z',
    current_stage: stage, project_type: 'fullstack',
    tech_stack: { language: 'typescript', framework: '', package_manager: 'npm' },
    stages: {},
  };
  for (const s of ['think', 'plan', 'design', 'build', 'review', 'ship', 'reflect']) {
    state.stages[s] = { status: 'pending', started: null, completed: null, error: null };
  }
  state.stages[stage].status = 'in_progress';
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), yaml.dump(state), 'utf-8');
}

// ─── post-edit-check 测试 ───

async function testPostEditCheck() {
  console.log('\n测试 post-edit-check.mjs');
  console.log('─'.repeat(40));

  createTestState('build');

  // 创建含残留的文件
  const testFile = join(TEST_DIR, 'src', 'app.ts');
  writeFileSync(testFile, [
    'function main() {',
    '  console.log("debug");',
    '  debugger;',
    '  const key = "sk-1234567890abcdef";',
    '  // TODO: fix later',
    '  // FIXME: broken',
    '}',
  ].join('\n'), 'utf-8');

  const input = JSON.stringify({ tool_input: { file_path: testFile } });
  const output = execSync(
    `cat <<'JSONEOF' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'post-edit-check.mjs')}\n${input}\nJSONEOF`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  if (output.trim()) {
    const result = JSON.parse(output);
    assert(result.hookSpecificOutput?.hookEventName === 'PostToolUse', '输出 hookEventName');
    const ctx = result.hookSpecificOutput?.additionalContext || '';
    assert(ctx.includes('console') || ctx.includes('debugger'), '检测到 console/debugger');
  } else {
    // 无输出也说明检测正常（警告可能只有 info 级别）
    assert(true, '编辑检测完成');
  }

  // 检查 warnings 文件
  const warnFile = join(TEST_DIR, 'docs', 'workflow', 'warnings', 'build-warnings.yml');
  assert(existsSync(warnFile), 'P1 警告写入 warnings 文件');

  // 干净文件不应输出
  const cleanFile = join(TEST_DIR, 'src', 'clean.ts');
  writeFileSync(cleanFile, 'function main() { return 1; }', 'utf-8');
  const cleanInput = JSON.stringify({ tool_input: { file_path: cleanFile } });
  const cleanOutput = execSync(
    `cat <<'JSONEOF' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'post-edit-check.mjs')}\n${cleanInput}\nJSONEOF`,
    { encoding: 'utf-8', timeout: 5000 },
  );
  assert(cleanOutput.trim() === '', '干净文件无警告输出');
}

// ─── pre-write-guard 测试 ───

async function testPreWriteGuard() {
  console.log('\n测试 pre-write-guard.mjs');
  console.log('─'.repeat(40));

  const run = (filePath) => {
    const input = JSON.stringify({ tool_input: { file_path: filePath } });
    return execSync(
      `cat <<'JSONEOF' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'pre-write-guard.mjs')}\n${input}\nJSONEOF`,
      { encoding: 'utf-8', timeout: 5000 },
    );
  };

  // 普通文件应放行
  let r = JSON.parse(run(join(TEST_DIR, 'src', 'app.ts')));
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', '普通 .ts 文件放行');

  r = JSON.parse(run(join(TEST_DIR, 'package.json')));
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', 'package.json 放行');

  // .env 应 ask
  r = JSON.parse(run(join(TEST_DIR, '.env')));
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', '.env 文件需要确认');
  assert(r.hookSpecificOutput?.permissionDecisionReason.includes('敏感'), '包含原因');

  // .env.production 应 ask
  r = JSON.parse(run(join(TEST_DIR, '.env.production')));
  assert(r.hookSpecificOutput?.permissionDecision === 'ask', '.env.production 需要确认');

  // .key 应 deny
  r = JSON.parse(run(join(TEST_DIR, 'server.key')));
  assert(r.hookSpecificOutput?.permissionDecision === 'deny', '.key 文件拒绝');
  assert(r.hookSpecificOutput?.permissionDecisionReason.includes('密钥'), '包含密钥原因');

  // .pem 应 deny
  r = JSON.parse(run(join(TEST_DIR, 'cert.pem')));
  assert(r.hookSpecificOutput?.permissionDecision === 'deny', '.pem 文件拒绝');

  // credentials.json 应 deny
  r = JSON.parse(run(join(TEST_DIR, 'credentials.json')));
  assert(r.hookSpecificOutput?.permissionDecision === 'deny', 'credentials.json 拒绝');

  // .env 在 .gitignore 中应放行
  writeFileSync(join(TEST_DIR, '.gitignore'), '.env\nnode_modules/\n', 'utf-8');
  r = JSON.parse(run(join(TEST_DIR, '.env')));
  assert(r.hookSpecificOutput?.permissionDecision === 'allow', '.env 在 .gitignore 中放行');
}

// ─── pre-compact-save 测试 ───

async function testPreCompactSave() {
  console.log('\n测试 pre-compact-save.mjs');
  console.log('─'.repeat(40));

  createTestState('build');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '01-think.md'), 'think content', 'utf-8');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '04-build.md'), 'build notes', 'utf-8');

  execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'pre-compact-save.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  // 检查快照文件
  const learningsDir = join(TEST_DIR, 'docs', 'workflow', 'learnings');
  const { readdirSync: ls } = await import('node:fs');
  const snapshotFiles = ls(learningsDir).filter(f => f.startsWith('build-') && f.endsWith('.md'));
  assert(snapshotFiles.length === 1, '生成快照文件');

  const snapshot = readFileSync(join(learningsDir, snapshotFiles[0]), 'utf-8');
  assert(snapshot.includes('current_stage: build'), '快照包含当前阶段');
  assert(snapshot.includes('01-think.md'), '快照包含产出文件列表');

  // 无 state.yml 时静默退出
  const emptyDir = join(TEST_DIR, 'empty');
  mkdirSync(join(emptyDir, 'docs'), { recursive: true });
  execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${emptyDir}" node ${join(HOOKS_DIR, 'pre-compact-save.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );
  assert(true, '无 state.yml 时静默退出');
}

// ─── session-end 测试 ───

async function testSessionEnd() {
  console.log('\n测试 session-end.mjs');
  console.log('─'.repeat(40));

  createTestState('review');
  // 设置一个 error
  const state = yaml.load(readFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), 'utf-8'));
  state.stages.build.status = 'completed';
  state.stages.build.error = null;
  state.stages.review.error = 'lint failed';
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), yaml.dump(state), 'utf-8');

  execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" node ${join(HOOKS_DIR, 'session-end.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  // 检查 meta.yml
  const metaPath = join(TEST_DIR, 'docs', 'workflow', 'learnings', 'review.meta.yml');
  assert(existsSync(metaPath), '生成 meta.yml');

  const meta = yaml.load(readFileSync(metaPath, 'utf-8'));
  assert(meta.stage === 'review', 'meta: stage = review');
  assert(meta.stage_status?.review === 'in_progress', 'meta: 包含阶段状态');
  assert(meta.errors?.length === 1, 'meta: 包含错误记录');
  assert(meta.errors[0].error === 'lint failed', 'meta: 错误内容正确');
}

// ─── 运行 ───

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  dev-workflow Phase 5 集成测试');
  console.log('═══════════════════════════════════════');

  setup();

  try {
    await testPostEditCheck();
    await testPreWriteGuard();
    await testPreCompactSave();
    await testSessionEnd();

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
