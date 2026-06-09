#!/usr/bin/env node
// quality-gate CLI — 供编排器和 skill 调用的质量门禁检查
//
// 用法：
//   node gate.mjs checkP0 <projectRoot> <stage>
//   node gate.mjs checkP1 <projectRoot> <stage>
//   node gate.mjs report <projectRoot> <stage>

import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_DIR = resolve(__dirname, '..');

const args = process.argv.slice(2);
const action = args[0];
const projectRoot = args[1] || process.cwd();
const stage = args[2];

if (!action || !stage) {
  console.error('用法: node gate.mjs <checkP0|checkP1|report> <projectRoot> <stage>');
  process.exit(1);
}

const { checkP0, checkP1, fullGateReport } = await import(join(PKG_DIR, 'hooks', 'lib', 'quality-gate.mjs'));

switch (action) {
  case 'checkP0': {
    const result = checkP0(projectRoot, stage);
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.passed ? 0 : 1);
  }
  case 'checkP1': {
    const result = checkP1(projectRoot, stage);
    console.log(JSON.stringify(result, null, 2));
    break;
  }
  case 'report': {
    const report = fullGateReport(projectRoot, stage);
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.canTransition ? 0 : 1);
  }
  default:
    console.error(`未知操作: ${action}`);
    process.exit(1);
}
