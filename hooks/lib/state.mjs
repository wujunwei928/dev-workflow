/**
 * state.yml 读写工具
 *
 * 管理 docs/workflow/state.yml 的创建、读取、更新操作。
 * 所有路径都相对于项目根目录。
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { load as yamlLoad, dump as yamlDump } from './yaml.mjs';

const STAGES = ['think', 'plan', 'design', 'build', 'review', 'ship', 'reflect'];

const STAGE_DEFAULTS = {
  status: 'pending',
  started: null,
  completed: null,
  error: null,
};

function ensureDir(filePath) {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

/**
 * 获取 state.yml 的完整路径
 */
export function getStatePath(projectRoot) {
  return join(projectRoot, 'docs', 'workflow', 'state.yml');
}

/**
 * 获取运行时目录路径
 */
export function getWorkflowDir(projectRoot) {
  return join(projectRoot, 'docs', 'workflow');
}

/**
 * 读取 state.yml，不存在返回 null
 */
export function readState(projectRoot) {
  const filePath = getStatePath(projectRoot);
  if (!existsSync(filePath)) return null;

  const content = readFileSync(filePath, 'utf-8');
  return yamlLoad(content);
}

/**
 * 写入 state.yml
 */
export function writeState(projectRoot, state) {
  state.updated = new Date().toISOString();
  const filePath = getStatePath(projectRoot);
  ensureDir(filePath);
  writeFileSync(filePath, yamlDump(state) + '\n', 'utf-8');
}

/**
 * 创建初始 state.yml
 */
export function createState(projectRoot, projectInfo = {}) {
  const now = new Date().toISOString();

  const stages = {};
  for (const stage of STAGES) {
    stages[stage] = { ...STAGE_DEFAULTS };
  }

  const state = {
    project: projectInfo.name || '',
    created: now,
    updated: now,
    current_stage: 'think',
    project_type: projectInfo.projectType || 'fullstack',
    tech_stack: {
      language: projectInfo.language || '',
      framework: projectInfo.framework || '',
      package_manager: projectInfo.packageManager || '',
    },
    stages,
  };

  ensureDir(getStatePath(projectRoot));
  writeState(projectRoot, state);

  return state;
}

/**
 * 获取当前阶段名
 */
export function getCurrentStage(projectRoot) {
  const state = readState(projectRoot);
  return state?.current_stage || null;
}

/**
 * 更新阶段状态
 */
export function updateStage(projectRoot, stage, status, error = null) {
  const state = readState(projectRoot);
  if (!state) return null;

  if (!state.stages[stage]) {
    state.stages[stage] = { ...STAGE_DEFAULTS };
  }

  state.stages[stage].status = status;

  if (status === 'in_progress') {
    state.stages[stage].started = new Date().toISOString();
    state.current_stage = stage;
  } else if (status === 'completed' || status === 'failed') {
    state.stages[stage].completed = new Date().toISOString();
  }

  if (error !== null) {
    state.stages[stage].error = error;
  }

  writeState(projectRoot, state);
  return state;
}

/**
 * 转换到下一阶段（带 P0 通过标记）
 */
export function transitionStage(projectRoot, fromStage, toStage) {
  const state = readState(projectRoot);
  if (!state) return null;

  if (state.stages[fromStage]) {
    state.stages[fromStage].status = 'completed';
    state.stages[fromStage].completed = new Date().toISOString();
  }

  state.current_stage = toStage;
  if (state.stages[toStage]) {
    state.stages[toStage].status = 'in_progress';
    state.stages[toStage].started = new Date().toISOString();
  }

  writeState(projectRoot, state);
  return state;
}

/**
 * 重做某个阶段（重置该阶段及后续所有阶段）
 */
export function redoStage(projectRoot, stage) {
  const state = readState(projectRoot);
  if (!state) return null;

  const stageIndex = STAGES.indexOf(stage);
  if (stageIndex === -1) return null;

  for (let i = stageIndex; i < STAGES.length; i++) {
    state.stages[STAGES[i]] = { ...STAGE_DEFAULTS };
  }

  state.current_stage = stage;
  state.stages[stage].status = 'in_progress';
  state.stages[stage].started = new Date().toISOString();

  writeState(projectRoot, state);
  return state;
}

/**
 * 获取阶段列表
 */
export function getStages() {
  return [...STAGES];
}

/**
 * 获取下一个阶段名
 */
export function getNextStage(currentStage) {
  const index = STAGES.indexOf(currentStage);
  if (index === -1 || index >= STAGES.length - 1) return null;
  return STAGES[index + 1];
}

/**
 * 获取所有阶段的状态摘要
 */
export function getStageSummary(projectRoot) {
  const state = readState(projectRoot);
  if (!state) return null;

  const summary = {};
  for (const stage of STAGES) {
    summary[stage] = state.stages[stage]?.status || 'pending';
  }
  return { current: state.current_stage, stages: summary };
}
