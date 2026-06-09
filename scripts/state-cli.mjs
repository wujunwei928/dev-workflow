#!/usr/bin/env node
// workflow-state CLI — 供各阶段 skill 调用的状态管理工具
//
// 用法：
//   workflow-state update <projectRoot> <stage> <status> [error]
//   workflow-state transition <projectRoot> <fromStage> <toStage>
//   workflow-state redo <projectRoot> <stage>
//   workflow-state current <projectRoot>
//   workflow-state summary <projectRoot>
//
// 运行环境检测：
//   - 源码包（scripts/）：从 ../hooks/lib/ 加载
//   - 安装目录（.claude/hooks/dev-workflow/bin/）：从 ../lib/ 加载

import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';
import { existsSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// 自动检测 lib 路径
const INSTALLED_LIB = join(__dirname, '..', 'lib', 'state.mjs');
const PKG_LIB = join(__dirname, '..', 'hooks', 'lib', 'state.mjs');
const LIB_PATH = existsSync(INSTALLED_LIB) ? INSTALLED_LIB : PKG_LIB;

const args = process.argv.slice(2);
const action = args[0];

async function loadStateModule() {
  return import(LIB_PATH);
}

switch (action) {
  case 'update': {
    const [, projectRoot, stage, status, error] = args;
    if (!projectRoot || !stage || !status) {
      console.error('用法: workflow-state update <projectRoot> <stage> <status> [error]');
      process.exit(1);
    }
    const { updateStage } = await loadStateModule();
    const result = updateStage(resolve(projectRoot), stage, status, error || null);
    if (!result) {
      console.error('错误: state.yml 不存在');
      process.exit(1);
    }
    console.log(JSON.stringify(result, null, 2));
    break;
  }

  case 'transition': {
    const [, projectRoot, fromStage, toStage] = args;
    if (!projectRoot || !fromStage || !toStage) {
      console.error('用法: workflow-state transition <projectRoot> <fromStage> <toStage>');
      process.exit(1);
    }
    const { transitionStage } = await loadStateModule();
    const result = transitionStage(resolve(projectRoot), fromStage, toStage);
    if (!result) {
      console.error('错误: state.yml 不存在');
      process.exit(1);
    }
    console.log(JSON.stringify(result, null, 2));
    break;
  }

  case 'redo': {
    const [, projectRoot, stage] = args;
    if (!projectRoot || !stage) {
      console.error('用法: workflow-state redo <projectRoot> <stage>');
      process.exit(1);
    }
    const { redoStage } = await loadStateModule();
    const result = redoStage(resolve(projectRoot), stage);
    if (!result) {
      console.error('错误: state.yml 不存在或阶段名无效');
      process.exit(1);
    }
    console.log(JSON.stringify(result, null, 2));
    break;
  }

  case 'current': {
    const [, projectRoot] = args;
    if (!projectRoot) {
      console.error('用法: workflow-state current <projectRoot>');
      process.exit(1);
    }
    const { getCurrentStage } = await loadStateModule();
    const current = getCurrentStage(resolve(projectRoot));
    console.log(current || '(none)');
    break;
  }

  case 'summary': {
    const [, projectRoot] = args;
    if (!projectRoot) {
      console.error('用法: workflow-state summary <projectRoot>');
      process.exit(1);
    }
    const { getStageSummary } = await loadStateModule();
    const summary = getStageSummary(resolve(projectRoot));
    if (!summary) {
      console.error('错误: state.yml 不存在');
      process.exit(1);
    }
    console.log(JSON.stringify(summary, null, 2));
    break;
  }

  default:
    console.error('用法: workflow-state <update|transition|redo|current|summary> ...');
    console.error('');
    console.error('命令:');
    console.error('  update <projectRoot> <stage> <status> [error]  更新阶段状态');
    console.error('  transition <projectRoot> <from> <to>           阶段转换');
    console.error('  redo <projectRoot> <stage>                     重做阶段');
    console.error('  current <projectRoot>                          查看当前阶段');
    console.error('  summary <projectRoot>                          查看状态摘要');
    process.exit(1);
}
