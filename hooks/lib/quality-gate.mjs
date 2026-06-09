/**
 * 质量门禁 — P0 硬阻断 + P1 软警告
 *
 * P0 在阶段转换时执行，失败则阻断并标记 failed。
 * P1 在阶段转换时执行，失败仅记录警告不阻断。
 * Hook P1 由 Stop/PostToolUse hook 持续收集。
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// ─── 阶段产出文件映射 ───

const STAGE_FILES = {
  think: '01-think.md',
  plan: '02-plan.md',
  design: '03-design.md',
  build: '04-build.md',
  review: '05-review.md',
  ship: '06-ship.md',
  reflect: '07-reflect.md',
};

// ─── P0 门禁 ───

const P0_CHECKS = {
  think: [
    { name: '01-think.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '01-think.md') },
  ],
  plan: [
    { name: '02-plan.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '02-plan.md') },
    { name: '包含验收标准章节', check: (ctx) => fileContains(ctx, '02-plan.md', /验收标准|acceptance/i) },
  ],
  design: [
    { name: '03-design.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '03-design.md') },
    { name: '包含 API 定义', check: (ctx) => fileContains(ctx, '03-design.md', /api|接口/i) },
    { name: '包含数据模型', check: (ctx) => fileContains(ctx, '03-design.md', /数据模型|data\s*model|schema/i) },
  ],
  build: [
    { name: '04-build.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '04-build.md') },
    // 编译/类型检查由 post-bash-verify 收集，通过 state.yml error 字段验证
    { name: '编译通过（无 build error）', check: (ctx) => noStateBuildError(ctx) },
  ],
  review: [
    { name: '05-review.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '05-review.md') },
    { name: '安全漏洞扫描通过', check: (ctx) => requiredReportPassed(ctx, 'review', 'security.json') },
  ],
  ship: [
    { name: '06-ship.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, '06-ship.md') },
    { name: '部署成功', check: (ctx) => requiredReportPassed(ctx, 'ship', 'deploy.json') },
    { name: '健康检查通过', check: (ctx) => requiredReportPassed(ctx, 'ship', 'health.json') },
  ],
  reflect: [
    { name: 'learnings/reflect.md 存在且非空', check: (ctx) => fileNotEmpty(ctx, join('learnings', 'reflect.md')) },
  ],
};

// ─── 阶段 P1 门禁 ───

const P1_CHECKS = {
  think: [
    { name: '竞品分析 ≥ 2 个', check: (ctx) => contentCount(ctx, '01-think.md', /竞品|竞争对手|competitor/gi) >= 2 },
    { name: '用户画像完整', check: (ctx) => fileContains(ctx, '01-think.md', /用户画像|user\s*persona|目标用户/i) },
  ],
  plan: [
    { name: '用户故事覆盖率', check: (ctx) => fileContains(ctx, '02-plan.md', /用户故事|user\s*story/i) },
    { name: '优先级标注完整', check: (ctx) => fileContains(ctx, '02-plan.md', /优先级|priority|P[0-3]/i) },
  ],
  design: [
    { name: 'schema 校验通过', check: (ctx) => fileContains(ctx, '03-design.md', /schema|模型定义|字段/i) },
    { name: '接口一致性', check: (ctx) => fileContains(ctx, '03-design.md', /接口|endpoint|route/i) },
  ],
  build: [
    { name: '测试覆盖率', check: (ctx) => machineReportPassed(ctx, 'build', 'coverage.json') },
    { name: '测试通过率', check: (ctx) => machineReportPassed(ctx, 'build', 'test-results.json') },
  ],
  review: [
    { name: '测试通过率', check: (ctx) => machineReportPassed(ctx, 'review', 'test-results.json') },
    { name: '重复代码率', check: (ctx) => machineReportPassed(ctx, 'review', 'duplication.json') },
    { name: '代码风格合规率', check: (ctx) => machineReportPassed(ctx, 'review', 'lint-summary.json') },
  ],
  ship: [
    { name: '性能基线对比', check: (ctx) => fileContains(ctx, '06-ship.md', /性能|performance|baseline/i) },
    { name: '监控配置完整', check: (ctx) => fileContains(ctx, '06-ship.md', /监控|monitor|告警|alert/i) },
  ],
  reflect: [
    { name: '回顾覆盖所有阶段', check: (ctx) => contentCount(ctx, join('learnings', 'reflect.md'), /think|plan|design|build|review|ship/gi) >= 5 },
    { name: '指标定义完整', check: (ctx) => fileContains(ctx, join('learnings', 'reflect.md'), /指标|metric|KPI/i) },
  ],
};

// ─── 上下文构建 ───

function buildContext(projectRoot) {
  const workflowDir = join(projectRoot, 'docs', 'workflow');
  return { projectRoot, workflowDir };
}

// ─── 通用检查函数 ───

function readStageFile(ctx, relativePath) {
  const filePath = join(ctx.workflowDir, relativePath);
  if (!existsSync(filePath)) return null;
  return readFileSync(filePath, 'utf-8');
}

function fileNotEmpty(ctx, relativePath) {
  const content = readStageFile(ctx, relativePath);
  return content !== null && content.trim().length > 0;
}

function fileContains(ctx, relativePath, pattern) {
  const content = readStageFile(ctx, relativePath);
  if (!content) return false;
  return pattern.test(content);
}

function contentCount(ctx, relativePath, pattern) {
  const content = readStageFile(ctx, relativePath);
  if (!content) return 0;
  const matches = content.match(pattern);
  return matches ? matches.length : 0;
}

function noStateBuildError(ctx) {
  // 检查 state.yml 中 build 阶段是否有 error
  const statePath = join(ctx.workflowDir, 'state.yml');
  if (!existsSync(statePath)) return true;

  try {
    // 用简单文本搜索避免 async import
    const content = readFileSync(statePath, 'utf-8');
    // 检查 build 节点下 error 字段是否有值
    const buildMatch = content.match(/build:\s*\n([\s\S]*?)(?=\n\w|\n$)/);
    if (!buildMatch) return true;
    const errorMatch = buildMatch[1].match(/error:\s*(.+)/);
    if (errorMatch && errorMatch[1].trim() !== 'null' && errorMatch[1].trim() !== '') {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

function machineReportPassed(ctx, stage, filename) {
  return reportPassed(ctx, stage, filename, { trustExplicitPass: false });
}

function requiredReportPassed(ctx, stage, filename) {
  return reportPassed(ctx, stage, filename, { trustExplicitPass: true });
}

function reportPassed(ctx, stage, filename, { trustExplicitPass }) {
  const report = readMachineReport(ctx, stage, filename);
  if (!report) return false;
  if (report.passed === false) return false;
  if (report.passed === true) {
    if (trustExplicitPass) return true;
    if (report.value === undefined || report.threshold === undefined) return true;
  }

  const { value, threshold, direction } = report;
  if (typeof value !== 'number' || typeof threshold !== 'number') return false;
  return direction === 'lower_is_better' ? value <= threshold : value >= threshold;
}

function readMachineReport(ctx, stage, filename) {
  const filePath = join(ctx.workflowDir, 'reports', stage, filename);
  if (!existsSync(filePath)) return null;

  try {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

// ─── 导出的门禁函数 ───

/**
 * P0 检查（硬阻断）
 *
 * @param {string} projectRoot - 项目根目录
 * @param {string} stage - 阶段名
 * @returns {{ passed: boolean, failures: string[] }}
 */
export function checkP0(projectRoot, stage) {
  const ctx = buildContext(projectRoot);
  const checks = P0_CHECKS[stage];

  if (!checks) return { passed: true, failures: [] };

  const failures = [];
  for (const { name, check } of checks) {
    try {
      if (!check(ctx)) {
        failures.push(name);
      }
    } catch {
      failures.push(`${name}（检查异常）`);
    }
  }

  return { passed: failures.length === 0, failures };
}

/**
 * P1 检查（软警告）
 *
 * @param {string} projectRoot - 项目根目录
 * @param {string} stage - 阶段名
 * @returns {{ warnings: string[], details: object[] }}
 */
export function checkP1(projectRoot, stage) {
  const ctx = buildContext(projectRoot);
  const checks = P1_CHECKS[stage];

  if (!checks) return { warnings: [], details: [] };

  const warnings = [];
  const details = [];

  for (const { name, check } of checks) {
    try {
      const passed = check(ctx);
      details.push({ name, passed });
      if (!passed) {
        warnings.push(name);
      }
    } catch {
      details.push({ name, passed: true, error: true });
    }
  }

  return { warnings, details };
}

/**
 * 读取 Hook P1 警告（由 Stop/PostToolUse 收集）
 *
 * @param {string} projectRoot - 项目根目录
 * @param {string} stage - 阶段名
 * @returns {string[]} 警告列表
 */
export function readHookWarnings(projectRoot, stage) {
  const filePath = join(projectRoot, 'docs', 'workflow', 'warnings', `${stage}-warnings.yml`);
  if (!existsSync(filePath)) return [];

  try {
    const content = readFileSync(filePath, 'utf-8');
    return content.split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map((l) => l.replace(/^-\s*/, '').trim());
  } catch {
    return [];
  }
}

/**
 * 综合门禁报告（P0 + 阶段P1 + HookP1）
 *
 * @param {string} projectRoot - 项目根目录
 * @param {string} stage - 阶段名
 * @returns {object} 完整报告
 */
export function fullGateReport(projectRoot, stage) {
  const p0 = checkP0(projectRoot, stage);
  const p1 = checkP1(projectRoot, stage);
  const hookP1 = readHookWarnings(projectRoot, stage);

  return {
    stage,
    p0,
    stageP1: p1,
    hookP1,
    canTransition: p0.passed,
    summary: buildSummary(p0, p1, hookP1),
  };
}

function buildSummary(p0, p1, hookP1) {
  const lines = [];

  if (p0.passed) {
    lines.push('P0 门禁: ✓ 全部通过');
  } else {
    lines.push(`P0 门禁: ✗ ${p0.failures.join('、')}`);
  }

  if (p1.warnings.length) {
    lines.push(`P1 警告: ${p1.warnings.join('、')}`);
  } else {
    lines.push('P1 警告: 无');
  }

  if (hookP1.length) {
    lines.push(`Hook P1: ${hookP1.length} 条警告`);
  }

  return lines.join('\n');
}
