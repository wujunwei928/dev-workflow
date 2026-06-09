#!/usr/bin/env node

/**
 * dev-workflow 安装脚本
 *
 * 用法：
 *   npx dev-workflow init      # 初始化安装
 *   npx dev-workflow upgrade   # 升级 hooks
 *   npx dev-workflow status    # 查看安装状态
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, readdirSync } from 'node:fs';
import { join, resolve, basename, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PKG_DIR = resolve(__dirname, '..');
const VERSION = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf-8')).version;

// ─── 工具函数 ───

function log(msg) {
  console.log(`[dev-workflow] ${msg}`);
}

function warn(msg) {
  console.warn(`[dev-workflow] ⚠ ${msg}`);
}

function error(msg) {
  console.error(`[dev-workflow] ✗ ${msg}`);
}

function success(msg) {
  console.log(`[dev-workflow] ✓ ${msg}`);
}

/**
 * 检测是否在 git 项目根目录
 */
function isGitRoot(dir) {
  return existsSync(join(dir, '.git'));
}

/**
 * 查找项目根目录（向上查找 .git）
 */
function findProjectRoot(startDir) {
  let dir = startDir;
  for (let i = 0; i < 10; i++) {
    if (isGitRoot(dir)) return dir;
    const parent = resolve(dir, '..');
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * 读取/创建 .claude/settings.json
 */
function loadProjectSettings(projectRoot) {
  const settingsDir = join(projectRoot, '.claude');
  const settingsPath = join(settingsDir, 'settings.json');

  if (!existsSync(settingsDir)) {
    mkdirSync(settingsDir, { recursive: true });
  }

  if (existsSync(settingsPath)) {
    try {
      return JSON.parse(readFileSync(settingsPath, 'utf-8'));
    } catch {
      warn('settings.json 解析失败，将覆盖');
      return {};
    }
  }

  return {};
}

function saveProjectSettings(projectRoot, settings) {
  const settingsPath = join(projectRoot, '.claude', 'settings.json');
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', 'utf-8');
}

/**
 * 构建 hooks 配置项（Claude Code 官方格式）
 *
 * 结构：{ hooks: { EventName: [{ matcher, hooks: [{ type, command, timeout }] }] } }
 */
function buildHooksConfig(hooksDir) {
  const mkHandler = (script, timeout) => {
    const handler = { type: 'command', command: `node ${hooksDir}/${script}` };
    if (timeout) handler.timeout = timeout;
    return handler;
  };

  return {
    SessionStart: [
      { matcher: '', hooks: [mkHandler('session-start.mjs')] },
    ],
    PreToolUse: [
      { matcher: 'Bash', hooks: [mkHandler('pre-bash-guard.mjs')] },
      { matcher: 'Edit|Write|MultiEdit', hooks: [mkHandler('pre-write-guard.mjs')] },
    ],
    PostToolUse: [
      { matcher: 'Edit|Write|MultiEdit', hooks: [mkHandler('post-edit-check.mjs')] },
      { matcher: 'Bash', hooks: [mkHandler('post-bash-verify.mjs')] },
    ],
    PostToolUseFailure: [
      { matcher: 'Bash', hooks: [mkHandler('post-bash-verify.mjs')] },
    ],
    Stop: [
      { matcher: '', hooks: [mkHandler('stop-format-lint.mjs')] },
    ],
    PostToolBatch: [
      { matcher: '', hooks: [mkHandler('post-batch-verify.mjs')] },
    ],
    PreCompact: [
      { matcher: '', hooks: [mkHandler('pre-compact-save.mjs')] },
    ],
    SessionEnd: [
      { matcher: '', hooks: [mkHandler('session-end.mjs', 10)] },
    ],
  };
}

/**
 * 注入 hooks 配置到 settings.json
 *
 * 幂等操作：已存在的 command 不会重复添加
 */
function injectHooks(settings, hooksDir) {
  if (!settings.hooks || typeof settings.hooks !== 'object' || Array.isArray(settings.hooks)) {
    settings.hooks = {};
  }

  const desired = buildHooksConfig(hooksDir);

  for (const [event, matcherGroups] of Object.entries(desired)) {
    if (!settings.hooks[event]) {
      settings.hooks[event] = [];
    }

    for (const group of matcherGroups) {
      const matcher = group.matcher || '';
      const existing = settings.hooks[event].find((g) => (g.matcher || '') === matcher);

      if (!existing) {
        settings.hooks[event].push(group);
      } else {
        // 以 command 为唯一标识，追加不存在的 handler
        const existingCmds = new Set(existing.hooks.map((h) => h.command));
        for (const handler of group.hooks) {
          if (!existingCmds.has(handler.command)) {
            existing.hooks.push(handler);
          }
        }
      }
    }
  }

  return settings;
}

/**
 * 复制 hooks 到目标项目
 */
function copyHooks(projectRoot) {
  const srcDir = join(PKG_DIR, 'hooks');
  const destDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow');

  if (!existsSync(destDir)) {
    mkdirSync(destDir, { recursive: true });
  }

  // 复制所有 .mjs 文件和 lib/ 目录（排除测试和 node_modules）
  const entries = readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;

    const src = join(srcDir, entry.name);
    const dest = join(destDir, entry.name);

    if (entry.isFile() && entry.name.endsWith('.mjs')) {
      cpSync(src, dest, { force: true });
    } else if (entry.isDirectory()) {
      cpSync(src, dest, {
        recursive: true,
        force: true,
        filter: (srcPath) => {
          const parts = srcPath.split(/[/\\]/);
          return !parts.includes('__tests__') && !parts.includes('node_modules');
        },
      });
    }
  }

  // 复制 CLI 工具到 bin/ 子目录（供安装后使用）
  const binDir = join(destDir, 'bin');
  if (!existsSync(binDir)) {
    mkdirSync(binDir, { recursive: true });
  }
  for (const cliFile of ['gate.mjs', 'state-cli.mjs']) {
    const src = join(PKG_DIR, 'scripts', cliFile);
    if (existsSync(src)) {
      cpSync(src, join(binDir, cliFile), { force: true });
    }
  }

  // 写入 VERSION
  writeFileSync(join(destDir, 'VERSION'), VERSION + '\n', 'utf-8');

  return destDir;
}

/**
 * 复制 skills 到 ~/.claude/skills/
 */
function copySkills() {
  const srcDir = join(PKG_DIR, 'skills');
  const destBase = join(homedir(), '.claude', 'skills');

  if (!existsSync(destBase)) {
    mkdirSync(destBase, { recursive: true });
  }

  // 复制所有 skill 目录
  if (existsSync(srcDir)) {
    const entries = readdirSync(srcDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const src = join(srcDir, entry.name);
        const dest = join(destBase, entry.name);
        cpSync(src, dest, { recursive: true, force: true });
      }
    }
  }

  // 复制编排器
  const orchestratorSrc = join(PKG_DIR, 'orchestrator');
  if (existsSync(orchestratorSrc)) {
    const orchestratorDest = join(destBase, 'dev-workflow');
    cpSync(orchestratorSrc, orchestratorDest, { recursive: true, force: true });
  }

  return destBase;
}

/**
 * 初始化 docs/workflow/ 目录
 */
function initWorkflowDir(projectRoot) {
  const workflowDir = join(projectRoot, 'docs', 'workflow');
  const dirs = [
    workflowDir,
    join(workflowDir, 'warnings'),
    join(workflowDir, 'reports', 'build'),
    join(workflowDir, 'reports', 'review'),
    join(workflowDir, 'reports', 'ship'),
    join(workflowDir, 'learnings'),
    join(workflowDir, 'archive'),
  ];

  for (const dir of dirs) {
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }

  // 创建阶段产出占位文件（空文件）
  const stageFiles = [
    '01-think.md',
    '02-plan.md',
    '03-design.md',
    '04-build.md',
    '05-review.md',
    '06-ship.md',
    '07-reflect.md',
  ];

  for (const file of stageFiles) {
    const filePath = join(workflowDir, file);
    if (!existsSync(filePath)) {
      writeFileSync(filePath, '', 'utf-8');
    }
  }

  return workflowDir;
}

/**
 * 创建初始 state.yml
 */
function initWorkflowState(projectRoot) {
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');

  if (existsSync(statePath)) {
    log('state.yml 已存在，跳过初始化');
    return;
  }

  // 动态导入 state.mjs 的函数来创建
  const projectName = basename(projectRoot);

  const now = new Date().toISOString();
  const state = {
    project: projectName,
    created: now,
    updated: now,
    current_stage: 'think',
    project_type: 'fullstack',
    tech_stack: {
      language: '',
      framework: '',
      package_manager: '',
    },
    stages: {},
  };

  const stageNames = ['think', 'plan', 'design', 'build', 'review', 'ship', 'reflect'];
  for (const stage of stageNames) {
    state.stages[stage] = {
      status: 'pending',
      started: null,
      completed: null,
      error: null,
    };
  }

  writeFileSync(statePath, yaml.dump(state, { lineWidth: -1, quotingType: '"' }) + '\n', 'utf-8');
  success(`state.yml 已创建 (${projectName})`);
}

/**
 * 自动检测技术栈并更新 state.yml
 */
async function detectAndUpdateTechStack(projectRoot) {
  try {
    // 动态导入 project-detect
    const detectModulePath = join(PKG_DIR, 'hooks', 'lib', 'project-detect.mjs');
    if (!existsSync(detectModulePath)) return;

    const { detectProject } = await import(detectModulePath);
    const detection = detectProject(projectRoot);

    if (detection.language || detection.framework) {
      const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');
      if (existsSync(statePath)) {
        const { readState, writeState } = await import(join(PKG_DIR, 'hooks', 'lib', 'state.mjs'));
        const state = readState(projectRoot);
        if (state) {
          state.project_type = detection.projectType;
          state.tech_stack = {
            language: detection.language,
            framework: detection.framework,
            package_manager: detection.packageManager,
          };
          writeState(projectRoot, state);
          success(`技术栈检测: ${detection.language} / ${detection.framework} / ${detection.projectType}`);
        }
      }
    }
  } catch (e) {
    // 检测失败不影响安装
    warn(`技术栈检测失败: ${e.message}`);
  }
}

// ─── 主命令 ───

async function cmdInit(projectRoot) {
  log(`初始化 dev-workflow v${VERSION}`);
  log(`项目根目录: ${projectRoot}`);
  console.log('');

  // 1. 复制 skills
  log('安装 skills...');
  const skillsDir = copySkills();
  success(`Skills 已安装到 ${skillsDir}`);
  console.log('');

  // 2. 复制 hooks
  log('安装 hooks...');
  const hooksDir = copyHooks(projectRoot);
  success(`Hooks 已安装到 ${hooksDir}`);
  console.log('');

  // 3. 注入 settings.json
  log('配置 hooks...');
  const settings = loadProjectSettings(projectRoot);
  const hooksRelPath = './.claude/hooks/dev-workflow';
  injectHooks(settings, hooksRelPath);
  saveProjectSettings(projectRoot, settings);
  success('settings.json 已更新');
  console.log('');

  // 4. 创建 workflow 目录
  log('创建 workflow 目录...');
  const workflowDir = initWorkflowDir(projectRoot);
  success(`目录已创建: ${workflowDir}`);
  console.log('');

  // 5. 初始化 state.yml
  log('初始化状态...');
  initWorkflowState(projectRoot);
  console.log('');

  // 6. 检测技术栈
  log('检测项目技术栈...');
  await detectAndUpdateTechStack(projectRoot);
  console.log('');

  // 7. 安装报告
  console.log('─'.repeat(50));
  success('dev-workflow 安装完成！');
  console.log('');
  console.log('  下一步：');
  console.log('    1. 在 Claude Code 中调用 /dev-workflow 开始工作流');
  console.log('    2. 或单独调用某个阶段 skill，如 /dev-think');
  console.log('');
  console.log(`  版本: ${VERSION}`);
  console.log(`  Hooks: ${hooksDir}`);
  console.log(`  Skills: ${skillsDir}`);
  console.log(`  状态: ${join(projectRoot, 'docs', 'workflow', 'state.yml')}`);
  console.log('─'.repeat(50));
}

async function cmdUpgrade(projectRoot) {
  log(`升级 dev-workflow 到 v${VERSION}...`);

  const hooksDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow');
  const currentVersion = existsSync(join(hooksDir, 'VERSION'))
    ? readFileSync(join(hooksDir, 'VERSION'), 'utf-8').trim()
    : '未知';

  log(`当前版本: ${currentVersion}`);
  console.log('');

  // 复制新的 hooks
  copyHooks(projectRoot);
  success('Hooks 已更新');

  // 更新 settings.json（确保配置完整）
  const settings = loadProjectSettings(projectRoot);
  injectHooks(settings, './.claude/hooks/dev-workflow');
  saveProjectSettings(projectRoot, settings);
  success('settings.json 已更新');

  // 复制 skills
  copySkills();
  success('Skills 已更新');

  console.log('');
  success(`升级完成: v${currentVersion} → v${VERSION}`);
}

async function cmdStatus(projectRoot) {
  const hooksDir = join(projectRoot, '.claude', 'hooks', 'dev-workflow');
  const settingsPath = join(projectRoot, '.claude', 'settings.json');
  const statePath = join(projectRoot, 'docs', 'workflow', 'state.yml');

  console.log(`dev-workflow v${VERSION} 状态`);
  console.log('');

  // Hooks
  const hooksInstalled = existsSync(hooksDir);
  const hookVersion = hooksInstalled && existsSync(join(hooksDir, 'VERSION'))
    ? readFileSync(join(hooksDir, 'VERSION'), 'utf-8').trim()
    : '未安装';

  console.log(`  Hooks: ${hooksInstalled ? `✓ 已安装 (v${hookVersion})` : '✗ 未安装'}`);
  console.log(`  路径: ${hooksDir}`);

  // Settings
  const hasSettings = existsSync(settingsPath);
  console.log(`  Settings: ${hasSettings ? '✓ 已配置' : '✗ 未配置'}`);

  // State
  const hasState = existsSync(statePath);
  console.log(`  State: ${hasState ? '✓ 已初始化' : '✗ 未初始化'}`);

  if (hasState) {
    try {
      const { readState, getStageSummary } = await import(join(PKG_DIR, 'hooks', 'lib', 'state.mjs'));
      const summary = getStageSummary(projectRoot);
      if (summary) {
        console.log(`  当前阶段: ${summary.current}`);
        for (const [stage, status] of Object.entries(summary.stages)) {
          const icon = status === 'completed' ? '✓' : status === 'in_progress' ? '→' : status === 'failed' ? '✗' : '○';
          console.log(`    ${icon} ${stage}: ${status}`);
        }
      }
    } catch {
      // 忽略
    }
  }
}

// ─── 入口 ───

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'init';

  const cwd = process.cwd();
  const projectRoot = findProjectRoot(cwd);

  if (!projectRoot && command !== 'help') {
    error('未找到 git 仓库。请在项目根目录运行。');
    process.exit(1);
  }

  switch (command) {
    case 'init':
      await cmdInit(projectRoot);
      break;
    case 'upgrade':
      await cmdUpgrade(projectRoot);
      break;
    case 'status':
      await cmdStatus(projectRoot);
      break;
    case 'help':
    case '--help':
    case '-h':
      console.log(`
dev-workflow v${VERSION} — AI 驱动的研发工作流系统

用法：
  npx dev-workflow init      初始化安装
  npx dev-workflow upgrade   升级到最新版本
  npx dev-workflow status    查看安装状态
  npx dev-workflow help      显示帮助信息
      `);
      break;
    default:
      error(`未知命令: ${command}`);
      console.log('运行 npx dev-workflow help 查看可用命令');
      process.exit(1);
  }
}

main().catch((e) => {
  error(e.message);
  process.exit(1);
});
