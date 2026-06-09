#!/usr/bin/env node

/**
 * Phase 3 集成测试
 *
 * 验证 quality-gate、post-bash-verify、post-batch-verify
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import yaml from 'js-yaml';

const TEST_DIR = join(tmpdir(), `dw-phase3-test-${Date.now()}`);
const HOOKS_DIR = join(process.cwd(), 'hooks');

function setup() {
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, '.git'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'build'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'review'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'warnings'), { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow', 'learnings'), { recursive: true });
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

// 创建基础 state.yml
function createTestState(stage = 'build') {
  const state = {
    project: 'test',
    created: '2026-06-10T00:00:00.000Z',
    updated: '2026-06-10T00:00:00.000Z',
    current_stage: stage,
    project_type: 'fullstack',
    tech_stack: { language: 'typescript', framework: 'Next.js', package_manager: 'npm' },
    stages: {},
  };
  const stageNames = ['think', 'plan', 'design', 'build', 'review', 'ship', 'reflect'];
  for (const s of stageNames) {
    state.stages[s] = { status: 'pending', started: null, completed: null, error: null };
  }
  state.stages[stage].status = 'in_progress';
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), yaml.dump(state), 'utf-8');
}

// ─── quality-gate 测试 ───

async function testQualityGate() {
  console.log('\n测试 quality-gate.mjs');
  console.log('─'.repeat(40));

  const { checkP0, checkP1, readHookWarnings, fullGateReport } = await import(join(process.cwd(), 'hooks', 'lib', 'quality-gate.mjs'));

  // === think 阶段 ===
  createTestState('think');

  // P0：空文件应失败
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '01-think.md'), '', 'utf-8');
  let r = checkP0(TEST_DIR, 'think');
  assert(!r.passed, 'think P0: 空 01-think.md 失败');

  // P0：有内容应通过
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '01-think.md'), '# Think\n产品定位分析\n竞品分析：产品A\n竞品分析：产品B\n用户画像：目标用户', 'utf-8');
  r = checkP0(TEST_DIR, 'think');
  assert(r.passed, 'think P0: 有内容通过');

  // P1
  r = checkP1(TEST_DIR, 'think');
  assert(r.warnings.length === 0, 'think P1: 竞品 ≥ 2 + 用户画像完整');

  // === plan 阶段 ===
  createTestState('plan');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '02-plan.md'), '# Plan\n## 验收标准\nAC1: 功能正常\n## 用户故事\nUS1: 作为用户\n## 优先级\nP0: 核心', 'utf-8');
  r = checkP0(TEST_DIR, 'plan');
  assert(r.passed, 'plan P0: 含验收标准');
  r = checkP1(TEST_DIR, 'plan');
  assert(r.warnings.length === 0, 'plan P1: 用户故事 + 优先级');

  // === design 阶段 ===
  createTestState('design');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '03-design.md'), '# Design\n## API 接口\nPOST /api/users\n## 数据模型 Schema\nUser { id, name }', 'utf-8');
  r = checkP0(TEST_DIR, 'design');
  assert(r.passed, 'design P0: API + 数据模型');
  r = checkP1(TEST_DIR, 'design');
  assert(r.warnings.length === 0, 'design P1: schema + 接口');

  // === build 阶段（机器产物）===
  createTestState('build');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '04-build.md'), 'build notes', 'utf-8');

  // 缺少机器报告时 P1 应产生警告，不能默认通过
  r = checkP0(TEST_DIR, 'build');
  assert(r.passed, 'build P0: 产出存在');
  r = checkP1(TEST_DIR, 'build');
  assert(r.warnings.length === 2, 'build P1: 缺少覆盖率/测试报告时警告');

  // 添加通过的机器产物
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'build', 'coverage.json'), JSON.stringify({
    metric: 'test_coverage', value: 85, threshold: 80, direction: 'higher_is_better', unit: 'percent', passed: true,
  }), 'utf-8');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'build', 'test-results.json'), JSON.stringify({
    metric: 'test_pass_rate', value: 100, threshold: 100, direction: 'higher_is_better', unit: 'percent', passed: true,
  }), 'utf-8');
  r = checkP1(TEST_DIR, 'build');
  assert(r.warnings.length === 0, 'build P1: 覆盖率 85% + 通过率 100% 通过');

  // 覆盖率不达标
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'build', 'coverage.json'), JSON.stringify({
    metric: 'test_coverage', value: 60, threshold: 80, direction: 'higher_is_better', unit: 'percent', passed: false,
  }), 'utf-8');
  r = checkP1(TEST_DIR, 'build');
  assert(r.warnings.length === 1, 'build P1: 覆盖率 60% 警告');

  // === review 阶段（P0 安全报告）===
  createTestState('review');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', '05-review.md'), 'review notes', 'utf-8');
  r = checkP0(TEST_DIR, 'review');
  assert(!r.passed, 'review P0: 缺少 security.json 时失败');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'reports', 'review', 'security.json'), JSON.stringify({
    metric: 'critical_high_vulnerabilities', value: 0, threshold: 0, direction: 'lower_is_better', unit: 'count', passed: true,
  }), 'utf-8');
  r = checkP0(TEST_DIR, 'review');
  assert(r.passed, 'review P0: security.json 通过时通过');

  // === reflect 阶段 ===
  createTestState('reflect');
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'learnings', 'reflect.md'), '# Reflect\nthink阶段回顾\nplan阶段回顾\ndesign阶段回顾\nbuild阶段回顾\nreview阶段回顾\nship阶段回顾\n## 指标 Metric\n定义了 KPI', 'utf-8');
  r = checkP0(TEST_DIR, 'reflect');
  assert(r.passed, 'reflect P0: learnings 存在');
  r = checkP1(TEST_DIR, 'reflect');
  assert(r.warnings.length === 0, 'reflect P1: 覆盖所有阶段 + 指标');

  // === Hook P1 警告读取 ===
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'warnings', 'build-warnings.yml'), '- lint: unused var\n- 残留: console.log\n', 'utf-8');
  const hookWarnings = readHookWarnings(TEST_DIR, 'build');
  assert(hookWarnings.length === 2, 'readHookWarnings: 读取 2 条警告');

  // === fullGateReport ===
  const report = fullGateReport(TEST_DIR, 'build');
  assert(report.canTransition === true, 'fullGateReport: build 可转换（P0 通过）');
  assert(report.hookP1.length === 2, 'fullGateReport: 包含 2 条 Hook P1');
}

// ─── post-bash-verify 测试 ───

async function testPostBashVerify() {
  console.log('\n测试 post-bash-verify.mjs');
  console.log('─'.repeat(40));

  const sessionId = 'test-session';
  const tmpDir = join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId);

  // 成功命令
  const successInput = JSON.stringify({
    tool_use_id: 'tool-001',
    tool_input: { command: 'npm test' },
    tool_result: { exitCode: 0, stderr: '' },
  });

  execSync(
    `echo '${successInput}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" CLAUDE_SESSION_ID="${sessionId}" node ${join(HOOKS_DIR, 'post-bash-verify.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  assert(existsSync(join(tmpDir, 'tool-001.json')), '成功命令写入分片');

  const shard = JSON.parse(readFileSync(join(tmpDir, 'tool-001.json'), 'utf-8'));
  assert(shard.exitCode === 0, '分片: exitCode = 0');
  assert(shard.error === null, '分片: error = null');

  // 失败命令
  const failInput = JSON.stringify({
    tool_use_id: 'tool-002',
    tool_input: { command: 'npm run build' },
    tool_result: { exitCode: 1, stderr: 'Error: type check failed src/main.ts error TS2322' },
  });

  const failOutput = execSync(
    `cat <<'JSONEOF' | CLAUDE_PROJECT_DIR="${TEST_DIR}" CLAUDE_SESSION_ID="${sessionId}" node ${join(HOOKS_DIR, 'post-bash-verify.mjs')}\n${failInput}\nJSONEOF`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  assert(existsSync(join(tmpDir, 'tool-002.json')), '失败命令写入分片');

  const failShard = JSON.parse(readFileSync(join(tmpDir, 'tool-002.json'), 'utf-8'));
  assert(failShard.exitCode === 1, '失败分片: exitCode = 1');
  assert(failShard.error !== null, '失败分片: error 有值');

  // 验证失败输出了错误摘要
  if (failOutput.trim()) {
    const parsed = JSON.parse(failOutput);
    assert(parsed.hookSpecificOutput?.additionalContext?.includes('失败'), '失败命令输出错误摘要');
  }
}

// ─── post-batch-verify 测试 ───

async function testPostBatchVerify() {
  console.log('\n测试 post-batch-verify.mjs');
  console.log('─'.repeat(40));

  createTestState('build');

  const sessionId = 'test-batch';
  const tmpDir = join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', sessionId);
  mkdirSync(tmpDir, { recursive: true });

  // 写入混合分片
  writeFileSync(join(tmpDir, 'shard-1.json'), JSON.stringify({
    tool: 'Bash', command: 'npm test', exitCode: 0, error: null,
  }), 'utf-8');
  writeFileSync(join(tmpDir, 'shard-2.json'), JSON.stringify({
    tool: 'Bash', command: 'npm run build', exitCode: 1, error: 'type check failed',
  }), 'utf-8');
  writeFileSync(join(tmpDir, 'shard-3.json'), JSON.stringify({
    tool: 'Bash', command: 'npm run lint', exitCode: 0, error: null,
  }), 'utf-8');

  const output = execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" CLAUDE_SESSION_ID="${sessionId}" node ${join(HOOKS_DIR, 'post-batch-verify.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );

  // 分片应被清理
  assert(!existsSync(tmpDir), '分片清理完成');

  // 输出包含汇总
  if (output.trim()) {
    const parsed = JSON.parse(output);
    assert(parsed.hookSpecificOutput?.hookEventName === 'PostToolBatch', '输出 hookEventName');
    assert(parsed.hookSpecificOutput?.additionalContext?.includes('1 失败'), '汇总包含失败数');
  }

  // state.yml 应被更新 error（npm run build 是构建命令）
  const state = yaml.load(readFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), 'utf-8'));
  assert(state.stages.build.error !== null, 'state.yml build.error 被更新');

  // --- 非构建命令不应写入 error ---
  createTestState('build');
  const tmpDir2 = join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', 'test-batch2');
  mkdirSync(tmpDir2, { recursive: true });
  writeFileSync(join(tmpDir2, 's1.json'), JSON.stringify({
    tool: 'Bash', command: 'ls -la', exitCode: 1, error: 'permission denied',
  }), 'utf-8');

  execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" CLAUDE_SESSION_ID="test-batch2" node ${join(HOOKS_DIR, 'post-batch-verify.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );
  const state2 = yaml.load(readFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), 'utf-8'));
  assert(state2.stages.build.error === null, '非构建命令不写入 state error');

  // --- 成功构建命令应清除之前的 error ---
  createTestState('build');
  // 先设置一个 error
  const stateWithErr = yaml.load(readFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), 'utf-8'));
  stateWithErr.stages.build.error = 'old build error';
  writeFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), yaml.dump(stateWithErr), 'utf-8');

  const tmpDir3 = join(TEST_DIR, '.claude', 'hooks', 'dev-workflow', 'tmp', 'test-batch3');
  mkdirSync(tmpDir3, { recursive: true });
  writeFileSync(join(tmpDir3, 's1.json'), JSON.stringify({
    tool: 'Bash', command: 'npm run build', exitCode: 0, error: null,
  }), 'utf-8');

  execSync(
    `echo '{}' | CLAUDE_PROJECT_DIR="${TEST_DIR}" CLAUDE_SESSION_ID="test-batch3" node ${join(HOOKS_DIR, 'post-batch-verify.mjs')}`,
    { encoding: 'utf-8', timeout: 5000 },
  );
  const state3 = yaml.load(readFileSync(join(TEST_DIR, 'docs', 'workflow', 'state.yml'), 'utf-8'));
  assert(state3.stages.build.error === null, '成功构建命令清除 state error');
}

// ─── 运行 ───

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  dev-workflow Phase 3 集成测试');
  console.log('═══════════════════════════════════════');

  setup();

  try {
    await testQualityGate();
    await testPostBashVerify();
    await testPostBatchVerify();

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
