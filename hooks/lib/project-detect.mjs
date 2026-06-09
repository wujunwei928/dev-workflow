/**
 * 项目环境检测
 *
 * 自动检测项目的技术栈：语言、框架、包管理器、项目类型。
 * 通过探测文件系统特征文件判断，不依赖命令执行。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 特征文件到语言/框架的映射
 */
const LANGUAGE_MARKERS = [
  // Go
  { file: 'go.mod', language: 'go', packageManager: 'go' },
  // Rust
  { file: 'Cargo.toml', language: 'rust', packageManager: 'cargo' },
  // Python
  { file: 'pyproject.toml', language: 'python', packageManager: 'pip' },
  { file: 'requirements.txt', language: 'python', packageManager: 'pip' },
  { file: 'Pipfile', language: 'python', packageManager: 'pipenv' },
  { file: 'poetry.lock', language: 'python', packageManager: 'poetry' },
  // Java
  { file: 'pom.xml', language: 'java', packageManager: 'maven' },
  { file: 'build.gradle', language: 'java', packageManager: 'gradle' },
  { file: 'build.gradle.kts', language: 'java', packageManager: 'gradle' },
  // Ruby
  { file: 'Gemfile', language: 'ruby', packageManager: 'bundler' },
  // PHP
  { file: 'composer.json', language: 'php', packageManager: 'composer' },
  // Elixir
  { file: 'mix.exs', language: 'elixir', packageManager: 'mix' },
  // Swift
  { file: 'Package.swift', language: 'swift', packageManager: 'spm' },
  // Kotlin
  { file: 'settings.gradle.kts', language: 'kotlin', packageManager: 'gradle' },
];

const NODE_PACKAGE_MANAGERS = [
  { lockFile: 'pnpm-lock.yaml', packageManager: 'pnpm' },
  { lockFile: 'yarn.lock', packageManager: 'yarn' },
  { lockFile: 'bun.lockb', packageManager: 'bun' },
  { lockFile: 'package-lock.json', packageManager: 'npm' },
];

/**
 * 前端框架特征
 */
const FRONTEND_FRAMEWORKS = [
  { dep: 'next', framework: 'Next.js' },
  { dep: 'nuxt', framework: 'Nuxt' },
  { dep: '@sveltejs/kit', framework: 'SvelteKit' },
  { dep: 'vue', framework: 'Vue' },
  { dep: 'react', framework: 'React' },
  { dep: '@angular/core', framework: 'Angular' },
  { dep: 'svelte', framework: 'Svelte' },
  { dep: 'astro', framework: 'Astro' },
  { dep: '@remix-run/react', framework: 'Remix' },
  { dep: 'solid-js', framework: 'SolidJS' },
];

/**
 * 后端框架特征
 */
const BACKEND_FRAMEWORKS = [
  { dep: 'express', framework: 'Express' },
  { dep: 'koa', framework: 'Koa' },
  { dep: 'fastify', framework: 'Fastify' },
  { dep: 'hono', framework: 'Hono' },
  { dep: '@hono/node-server', framework: 'Hono' },
  { dep: 'nest', framework: 'NestJS' },
  { dep: '@nestjs/core', framework: 'NestJS' },
  { dep: 'egg', framework: 'Egg.js' },
  { dep: 'midway', framework: 'Midway' },
  { dep: '@midwayjs/core', framework: 'Midway' },
];

/**
 * Go 后端框架特征（通过 import 路径检测）
 */
const GO_FRAMEWORKS = [
  { file: 'go.mod', importPath: 'github.com/labstack/echo', framework: 'Echo' },
  { file: 'go.mod', importPath: 'github.com/gin-gonic/gin', framework: 'Gin' },
  { file: 'go.mod', importPath: 'github.com/gofiber/fiber', framework: 'Fiber' },
  { file: 'go.mod', importPath: 'github.com/go-chi/chi', framework: 'Chi' },
];

/**
 * Python 后端框架特征
 */
const PYTHON_FRAMEWORKS = [
  { dep: 'django', framework: 'Django' },
  { dep: 'flask', framework: 'Flask' },
  { dep: 'fastapi', framework: 'FastAPI' },
  { dep: 'starlette', framework: 'Starlette' },
];

/**
 * 安全读取 JSON 文件
 */
function readJsonSafe(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

/**
 * 从 package.json 检测依赖中的框架
 */
function detectNodeFrameworks(packageJson) {
  const allDeps = {
    ...(packageJson.dependencies || {}),
    ...(packageJson.devDependencies || {}),
  };

  const frameworks = [];

  for (const { dep, framework } of FRONTEND_FRAMEWORKS) {
    if (allDeps[dep]) frameworks.push({ name: framework, type: 'frontend' });
  }

  for (const { dep, framework } of BACKEND_FRAMEWORKS) {
    if (allDeps[dep]) frameworks.push({ name: framework, type: 'backend' });
  }

  return frameworks;
}

/**
 * 从 go.mod 检测 Go 框架
 */
function detectGoFrameworks(projectRoot) {
  const goModPath = join(projectRoot, 'go.mod');
  if (!existsSync(goModPath)) return [];

  const content = readFileSync(goModPath, 'utf-8');
  const frameworks = [];

  for (const { importPath, framework } of GO_FRAMEWORKS) {
    if (content.includes(importPath)) {
      frameworks.push({ name: framework, type: 'backend' });
    }
  }

  return frameworks;
}

/**
 * 从 Python 依赖文件检测框架
 */
function detectPythonFrameworks(projectRoot) {
  const frameworks = [];

  // pyproject.toml
  const pyprojectPath = join(projectRoot, 'pyproject.toml');
  if (existsSync(pyprojectPath)) {
    const content = readFileSync(pyprojectPath, 'utf-8');
    for (const { dep, framework } of PYTHON_FRAMEWORKS) {
      if (content.includes(dep)) {
        frameworks.push({ name: framework, type: 'backend' });
      }
    }
  }

  // requirements.txt
  const reqPath = join(projectRoot, 'requirements.txt');
  if (existsSync(reqPath)) {
    const content = readFileSync(reqPath, 'utf-8');
    for (const { dep, framework } of PYTHON_FRAMEWORKS) {
      if (content.includes(dep)) {
        frameworks.push({ name: framework, type: 'backend' });
      }
    }
  }

  return frameworks;
}

/**
 * 判断项目类型（frontend / backend / fullstack）
 */
function classifyProjectType(frameworks, projectRoot) {
  const hasFrontend = frameworks.some((f) => f.type === 'frontend');
  const hasBackend = frameworks.some((f) => f.type === 'backend');

  if (hasFrontend && hasBackend) return 'fullstack';
  if (hasFrontend) return 'frontend';
  if (hasBackend) return 'backend';

  // 没检测到框架时，通过目录结构推断
  const hasPublicDir = existsSync(join(projectRoot, 'public'))
    || existsSync(join(projectRoot, 'src', 'app'))
    || existsSync(join(projectRoot, 'src', 'pages'))
    || existsSync(join(projectRoot, 'src', 'components'));

  const hasApiDir = existsSync(join(projectRoot, 'internal'))
    || existsSync(join(projectRoot, 'cmd'))
    || existsSync(join(projectRoot, 'api'))
    || existsSync(join(projectRoot, 'server'));

  if (hasPublicDir && hasApiDir) return 'fullstack';
  if (hasPublicDir) return 'frontend';
  if (hasApiDir) return 'backend';

  return 'fullstack';
}

/**
 * 检测 Node.js 包管理器
 */
function detectNodePackageManager(projectRoot) {
  for (const { lockFile, packageManager } of NODE_PACKAGE_MANAGERS) {
    if (existsSync(join(projectRoot, lockFile))) {
      return packageManager;
    }
  }
  return 'npm';
}

/**
 * 检测项目环境
 *
 * @param {string} projectRoot - 项目根目录绝对路径
 * @returns {object} 检测结果
 */
export function detectProject(projectRoot) {
  const result = {
    language: '',
    framework: '',
    packageManager: '',
    projectType: 'fullstack',
    frameworks: [],
  };

  // 1. 检测非 Node 语言
  for (const marker of LANGUAGE_MARKERS) {
    if (existsSync(join(projectRoot, marker.file))) {
      result.language = marker.language;
      result.packageManager = marker.packageManager;
      break;
    }
  }

  // 2. 检测 Node.js（优先级最低，因为很多项目有 package.json）
  const packageJsonPath = join(projectRoot, 'package.json');
  const hasPackageJson = existsSync(packageJsonPath);

  if (hasPackageJson) {
    result.language = result.language || 'javascript';
    result.packageManager = result.packageManager || detectNodePackageManager(projectRoot);

    // 从 package.json 检测 TypeScript
    const pkg = readJsonSafe(packageJsonPath);
    if (pkg) {
      const hasTs = existsSync(join(projectRoot, 'tsconfig.json'));
      if (hasTs) result.language = 'typescript';

      // 检测框架
      const frameworks = detectNodeFrameworks(pkg);
      result.frameworks.push(...frameworks);
    }
  }

  // 3. 检测 Go 框架
  if (result.language === 'go') {
    const frameworks = detectGoFrameworks(projectRoot);
    result.frameworks.push(...frameworks);
  }

  // 4. 检测 Python 框架
  if (result.language === 'python') {
    const frameworks = detectPythonFrameworks(projectRoot);
    result.frameworks.push(...frameworks);
  }

  // 5. 推断项目类型
  result.projectType = classifyProjectType(result.frameworks, projectRoot);

  // 6. 主框架名（优先前端，其次后端）
  const primary = result.frameworks.find((f) => f.type === 'frontend')
    || result.frameworks.find((f) => f.type === 'backend');
  result.framework = primary?.name || '';

  return result;
}

/**
 * 获取格式化的工具链命令
 *
 * 根据检测到的技术栈返回对应的格式化/lint/测试命令
 */
export function getToolchainCommands(projectRoot, detection) {
  const commands = {
    format: null,
    lint: null,
    test: null,
    build: null,
  };

  const { language, framework, packageManager } = detection;
  const pm = packageManager === 'npm' ? 'npx' : packageManager;
  const runCmd = packageManager === 'npm' ? 'npm run'
    : packageManager === 'pnpm' ? 'pnpm'
    : packageManager === 'yarn' ? 'yarn'
    : null;

  // 检查 package.json 中是否有对应 script
  const pkg = readJsonSafe(join(projectRoot, 'package.json'));
  const scripts = pkg?.scripts || {};

  if (language === 'typescript' || language === 'javascript') {
    // 格式化
    if (scripts.format) {
      commands.format = `${runCmd} format`;
    } else if (existsSync(join(projectRoot, '.prettierrc')) || existsSync(join(projectRoot, '.prettierrc.json'))) {
      commands.format = `${pm} prettier --write`;
    }

    // Lint
    if (scripts.lint) {
      commands.lint = `${runCmd} lint`;
    } else if (existsSync(join(projectRoot, '.eslintrc')) || existsSync(join(projectRoot, '.eslintrc.json')) || existsSync(join(projectRoot, 'eslint.config'))) {
      commands.lint = `${pm} eslint`;
    }

    // 测试
    if (scripts.test) {
      commands.test = `${runCmd} test`;
    }

    // 构建
    if (scripts.build) {
      commands.build = `${runCmd} build`;
    }
  } else if (language === 'go') {
    commands.format = 'gofmt -w .';
    commands.lint = 'golangci-lint run';
    commands.test = 'go test ./...';
    commands.build = 'go build ./...';
  } else if (language === 'python') {
    if (existsSync(join(projectRoot, 'pyproject.toml'))) {
      commands.format = 'ruff format';
      commands.lint = 'ruff check';
      commands.test = 'pytest';
    } else {
      commands.test = 'pytest';
    }
  } else if (language === 'rust') {
    commands.format = 'cargo fmt';
    commands.lint = 'cargo clippy';
    commands.test = 'cargo test';
    commands.build = 'cargo build';
  } else if (language === 'java') {
    const isGradle = existsSync(join(projectRoot, 'build.gradle')) || existsSync(join(projectRoot, 'build.gradle.kts'));
    const cmd = isGradle ? './gradlew' : './mvnw';
    commands.test = `${cmd} test`;
    commands.build = `${cmd} build`;
  }

  return commands;
}
