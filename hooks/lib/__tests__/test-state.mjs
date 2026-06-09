#!/usr/bin/env node

/**
 * Phase 1 集成测试
 *
 * 验证 state.mjs、project-detect.mjs、init.mjs 的核心功能
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// 测试临时目录
const TEST_DIR = join(tmpdir(), `dev-workflow-test-${Date.now()}`);

function setup() {
  mkdirSync(TEST_DIR, { recursive: true });
  mkdirSync(join(TEST_DIR, 'docs', 'workflow'), { recursive: true });
}

function cleanup() {
  if (existsSync(TEST_DIR)) {
    rmSync(TEST_DIR, { recursive: true, force: true });
  }
}

function assert(condition, message) {
  if (!condition) {
    console.error(`  ✗ ${message}`);
    process.exitCode = 1;
  } else {
    console.log(`  ✓ ${message}`);
  }
}

// ─── state.mjs 测试 ───

async function testStateModule() {
  console.log('\n测试 state.mjs');
  console.log('─'.repeat(40));

  const {
    readState, createState, writeState,
    getCurrentStage, updateStage, transitionStage,
    redoStage, getStages, getNextStage, getStageSummary,
  } = await import('../state.mjs');

  // 测试 createState
  const state = createState(TEST_DIR, {
    name: 'test-project',
    projectType: 'fullstack',
    language: 'typescript',
    framework: 'Next.js',
    packageManager: 'pnpm',
  });

  assert(state.project === 'test-project', 'createState: project 名称正确');
  assert(state.current_stage === 'think', 'createState: 初始阶段为 think');
  assert(state.stages.think.status === 'pending', 'createState: think 状态为 pending');
  assert(state.tech_stack.language === 'typescript', 'createState: 技术栈语言正确');

  // 测试 readState
  const read = readState(TEST_DIR);
  assert(read !== null, 'readState: 能读取 state.yml');
  assert(read.project === 'test-project', 'readState: 项目名称一致');
  assert(read.current_stage === 'think', 'readState: 当前阶段一致');

  // 测试 updateStage
  const updated = updateStage(TEST_DIR, 'think', 'in_progress');
  assert(updated.stages.think.status === 'in_progress', 'updateStage: think 状态更新');
  assert(updated.stages.think.started !== null, 'updateStage: started 有值');

  // 测试 getCurrentStage
  const current = getCurrentStage(TEST_DIR);
  assert(current === 'think', 'getCurrentStage: 返回当前阶段');

  // 测试 transitionStage
  const transitioned = transitionStage(TEST_DIR, 'think', 'plan');
  assert(transitioned.stages.think.status === 'completed', 'transitionStage: think 已完成');
  assert(transitioned.stages.plan.status === 'in_progress', 'transitionStage: plan 进行中');
  assert(transitioned.current_stage === 'plan', 'transitionStage: 当前阶段为 plan');

  // 测试 redoStage
  updateStage(TEST_DIR, 'plan', 'in_progress');
  transitionStage(TEST_DIR, 'plan', 'design');
  updateStage(TEST_DIR, 'design', 'in_progress');

  const redone = redoStage(TEST_DIR, 'plan');
  assert(redone.current_stage === 'plan', 'redoStage: 回退到 plan');
  assert(redone.stages.plan.status === 'in_progress', 'redoStage: plan 重新开始');
  assert(redone.stages.design.status === 'pending', 'redoStage: design 重置为 pending');

  // 测试 getStages
  const stages = getStages();
  assert(stages.length === 7, 'getStages: 返回 7 个阶段');
  assert(stages[0] === 'think', 'getStages: 第一个阶段是 think');
  assert(stages[6] === 'reflect', 'getStages: 最后阶段是 reflect');

  // 测试 getNextStage
  assert(getNextStage('think') === 'plan', 'getNextStage: think → plan');
  assert(getNextStage('reflect') === null, 'getNextStage: reflect 后无下一阶段');

  // 测试 getStageSummary
  const summary = getStageSummary(TEST_DIR);
  assert(summary.current === 'plan', 'getStageSummary: 当前阶段');
  assert(summary.stages.think === 'completed', 'getStageSummary: think 已完成');
  assert(summary.stages.plan === 'in_progress', 'getStageSummary: plan 进行中');
}

// ─── project-detect.mjs 测试 ───

async function testProjectDetect() {
  console.log('\n测试 project-detect.mjs');
  console.log('─'.repeat(40));

  const { detectProject, getToolchainCommands } = await import('../project-detect.mjs');

  // 测试 Node.js 项目检测
  writeFileSync(join(TEST_DIR, 'package.json'), JSON.stringify({
    dependencies: { express: '^4.0.0', react: '^18.0.0' },
    devDependencies: {},
  }), 'utf-8');
  writeFileSync(join(TEST_DIR, 'tsconfig.json'), '{}', 'utf-8');
  writeFileSync(join(TEST_DIR, 'package-lock.json'), '{}', 'utf-8');

  const detection = detectProject(TEST_DIR);
  assert(detection.language === 'typescript', 'detectProject: 检测到 TypeScript');
  assert(detection.packageManager === 'npm', 'detectProject: 检测到 npm');
  assert(detection.frameworks.some(f => f.name === 'React'), 'detectProject: 检测到 React');
  assert(detection.frameworks.some(f => f.name === 'Express'), 'detectProject: 检测到 Express');
  assert(detection.projectType === 'fullstack', 'detectProject: 检测为全栈');

  // 测试 Go 项目检测
  const goDir = join(TEST_DIR, 'go-test');
  mkdirSync(goDir, { recursive: true });
  writeFileSync(join(goDir, 'go.mod'), 'module example.com/test\n\ngo 1.21\nrequire github.com/gin-gonic/gin v1.9.0\n', 'utf-8');

  const goDetection = detectProject(goDir);
  assert(goDetection.language === 'go', 'detectProject: 检测到 Go');
  assert(goDetection.packageManager === 'go', 'detectProject: 检测到 go 包管理');
  assert(goDetection.frameworks.some(f => f.name === 'Gin'), 'detectProject: 检测到 Gin');
  assert(goDetection.projectType === 'backend', 'detectProject: Go 项目为后端');

  // 测试 getToolchainCommands
  const commands = getToolchainCommands(TEST_DIR, detection);
  // 测试用的 package.json 没有 scripts，所以 test 为 null
  assert(commands.format === null, 'getToolchainCommands: 无格式化命令（无 prettier）');
  assert(commands.test === null, 'getToolchainCommands: 无测试命令（无 scripts.test）');

  const goCommands = getToolchainCommands(goDir, goDetection);
  assert(goCommands.format === 'gofmt -w .', 'getToolchainCommands: Go 格式化命令');
  assert(goCommands.test === 'go test ./...', 'getToolchainCommands: Go 测试命令');
}

// ─── 运行 ───

async function main() {
  console.log('═══════════════════════════════════════');
  console.log('  dev-workflow Phase 1 集成测试');
  console.log('═══════════════════════════════════════');

  setup();

  try {
    await testStateModule();
    await testProjectDetect();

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
