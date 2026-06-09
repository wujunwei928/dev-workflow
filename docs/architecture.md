# dev-workflow v2 架构设计文档

## 概述

dev-workflow v2 是一套 AI 驱动的研发工作流系统，运行在 Claude Code 之上。由三层组成：**阶段管线**（显式研发流程）、**Hook 自动化层**（隐式质量保障）、**运行时状态**（持久化与连续性）。

## 系统架构

```
┌──────────────────────────────────────────────────────────────┐
│                        用户交互层                              │
│  "开始项目" / "继续开发" / "重做 design" / 单独调用 dev-think  │
└──────────────────────┬───────────────────────────────────────┘
                       │
┌──────────────────────▼───────────────────────────────────────┐
│                   dev-workflow 编排器                          │
│                                                               │
│  ┌─────┐  ┌─────┐  ┌─────┐  ┌──────┐  ┌──────┐  ┌──────┐  ┌──────┐  │
│  │think│→│plan │→│design│→│build │→│review│→│ ship │→│reflect│↺│
│  └──┬──┘  └──┬──┘  └──┬──┘  └──┬───┘  └──┬───┘  └──┬───┘  └──┬───┘  │
│     │        │        │       │         │         │         │      │
│     └────────┴────────┴───────┴─────────┴─────────┴─────────┘      │
│                         阶段转换时 P0/P1 质量门禁                    │
└──────────────────────┬───────────────────────────────────────┘
                       │
┌──────────────────────▼───────────────────────────────────────┐
│           Hook 自动化层（首批 10 handler / 8 类事件）            │
│               （Claude Code 共支持 30 个 Hook 事件）              │
│                                                               │
│  SessionStart ──► 上下文恢复（state.yml + 当前阶段 learnings）+ 环境检测 │
│  PreToolUse[Bash] ──► 危险命令拦截（rm -rf, force push）       │
│  PostToolUse[Edit|Write|MultiEdit] ──► 残留检测（console.log, debugger） │
│  PostToolUse/Failure[Bash] ──► 命令结果验证（双事件注册）      │
│  PreToolUse[Edit|Write|MultiEdit] ──► 敏感文件保护（.env, credentials）  │
│  PostToolBatch ──► 批量操作后汇总验证                           │
│  Stop ──► 批量格式化 + lint + P1 警告汇总                     │
│  PreCompact ──► 关键上下文持久化到 learnings/                  │
│  SessionEnd ──► 轻量元数据 + 成本追踪                           │
└──────────────────────┬───────────────────────────────────────┘
                       │
┌──────────────────────▼───────────────────────────────────────┐
│                运行时状态（目标项目 docs/workflow/）             │
│                                                               │
│  state.yml ── 状态机（当前阶段、项目类型、关键决策）            │
│  01-think.md ~ 07-reflect.md ── 阶段产出                      │
│  warnings/ ── P1 警告（Hook 持续收集）                         │
│  reports/ ── 机器产物（stage skill 生成，checkP1 读取）         │
│  learnings/ ── 持续学习产出（按阶段分类）                      │
│  archive/ ── 重做时的历史备份                                  │
└──────────────────────────────────────────────────────────────┘
```

## 阶段管线

### 7 个阶段

| # | Skill 名 | 阶段 | 核心职责 | 对应旧 skill |
|---|----------|------|---------|-------------|
| 1 | dev-think | 思考 | 产品定位、竞品分析、用户画像 | dev-discovery |
| 2 | dev-plan | 规划 | PRD、验收标准、优先级排序 | dev-analysis |
| 3 | dev-design | 设计 | 技术架构、数据模型、API 定义、实施计划 | dev-design |
| 4 | dev-build | 构建 | 前端/后端/全栈编码实现 | dev-build-frontend + dev-build-backend |
| 5 | dev-review | 审查 | 代码审查、测试、安全扫描 | dev-verify |
| 6 | dev-ship | 发布 | 部署、监控、告警配置 | dev-infra |
| 7 | dev-reflect | 回顾 | 复盘、学习提取、运营指标 | dev-growth |

### 阶段转换流程

```
Agent 完成当前阶段
        │
        ▼
Agent 建议"X 阶段已完成，是否进入 Y？"
        │
        ▼
用户确认 ──────── 否 ──► 停留在当前阶段
        │
       是
        │
        ▼
编排器执行 P0 质量门禁（checkP0）
        │
   ┌────┴────┐
   │         │
  通过      失败
   │         │
   ▼         ▼
执行阶段 P1（checkP1）    暂停，输出
读取 Hook P1 警告列表     错误报告
        │                    │
        ▼                    ▼
P0 通过 + P1 报告      用户处理后 resume
（阶段P1 + HookP1，不阻断）
        │
   │
   ▼
转换到下一阶段
```

### 特殊流程

**Build 阶段分支**：
```
dev-build 启动
    │
    ▼
检测项目技术栈
    │
    ├── 纯前端项目 ──► 只执行前端构建
    ├── 纯后端项目 ──► 只执行后端构建
    └── 全栈项目 ──► Agent 并行派发前端 + 后端子代理
```

**Reflect 循环**：
```
reflect 完成
    │
    ├── 管线终点 ──► workflow 结束
    ├── 迭代循环 ──► 回到 build（运营驱动）
    └── 独立运行 ──► 脱离管线，直接执行回顾
```

## Hook 自动化层

> **注意**：Claude Code 目前支持 30 个 Hook 事件。本系统首批实现 10 个 handler（覆盖 8 类事件），覆盖核心自动化需求。后续版本可按需扩展。

### 首批实现 vs 全量事件

| 本批实现 | 事件名 | Matcher | 说明 |
|----------|--------|---------|------|
| ✅ | SessionStart | — | 上下文恢复 + 环境检测 |
| ✅ | PreToolUse | Bash | 危险命令拦截 |
| ✅ | PreToolUse | Edit\|Write\|MultiEdit | 敏感文件保护 |
| ✅ | PostToolUse | Edit\|Write\|MultiEdit | 残留检测 |
| ✅ | PostToolUse | Bash | 命令结果验证（成功） |
| ✅ | PostToolUseFailure | Bash | 命令结果验证（失败） |
| ✅ | Stop | — | 批量格式化 + lint |
| ✅ | PostToolBatch | — | 批量操作后汇总验证 |
| ✅ | PreCompact | — | 上下文持久化 |
| ✅ | SessionEnd | — | 轻量级学习元数据 |
| 未来可选 | Setup | CLI 触发标志注入 |
| 未来可选 | UserPromptSubmit | 用户提示预处理 |
| 未来可选 | PermissionRequest | 权限决策自动化 |
| 未来可选 | PostToolUseFailure[non-Bash] | 非 Bash 工具失败处理（Bash 已在首批覆盖） |
| 未来可选 | Notification | 通知转发 |
| 未来可选 | PostCompact | 压缩后恢复 |
| 未来可选 | FileChanged | 文件变更监听 |
| ... | 其他 16 个事件 | 按需评估 |

### Hook 脚本清单

所有 Hook 脚本用 Node.js 编写，位于 `hooks/` 目录：

```
hooks/
├── session-start.mjs        # SessionStart
├── session-end.mjs          # SessionEnd
├── stop-format-lint.mjs     # Stop
├── pre-bash-guard.mjs       # PreToolUse[Bash]
├── post-edit-check.mjs      # PostToolUse[Edit|Write|MultiEdit]
├── post-bash-verify.mjs     # PostToolUse[Bash] + PostToolUseFailure[Bash]
├── pre-write-guard.mjs      # PreToolUse[Edit|Write|MultiEdit]
├── post-batch-verify.mjs    # PostToolBatch
├── pre-compact-save.mjs     # PreCompact
└── lib/
    ├── state.mjs            # state.yml 读写工具
    ├── quality-gate.mjs     # P0/P1 门禁检查
    ├── project-detect.mjs   # 项目环境检测
    └── learn.mjs            # 持续学习工具
```

### 各 Hook 详细行为

#### SessionStart
```javascript
// 1. 检查 docs/workflow/state.yml 是否存在
// 2. 存在 → 读取当前阶段、项目信息，输出上下文摘要
// 3. 不存在 → 无操作（非 workflow 项目）
// 4. 检测项目环境：语言、框架、包管理器
// 5. 读取 learnings/<stage>.md（仅当前阶段的自然语言摘要，不读 PreCompact 快照和 meta.yml）
```

#### PreToolUse[Bash]
```javascript
// 危险命令拦截，使用 Claude Code 结构化输出格式
// stdout 输出 JSON:
// {
//   "hookSpecificOutput": {
//     "hookEventName": "PreToolUse",
//     "permissionDecision": "ask"|"deny",
//     "permissionDecisionReason": "检测到危险命令..."
//   }
// }
//
// 危险命令模式匹配：
// - rm -rf / rm -r（非 node_modules/dist/.cache）
// - git push --force / git push -f
// - git reset --hard
// - DROP TABLE / DROP DATABASE
// - 删除整个目录
// 匹配到 → permissionDecision: "ask"
// 极端危险（如 rm -rf /）→ permissionDecision: "deny"
```

#### PostToolUse[Edit|Write|MultiEdit]
```javascript
// matcher: "Edit|Write|MultiEdit"
// 覆盖所有文件修改工具（Edit、Write、MultiEdit）
// 文件内容模式检测（P1 软警告）：
// - console.log / console.debug / console.warn
// - debugger 语句
// - TODO / FIXME / HACK 注释
// - 硬编码的 IP/密码/密钥
// 检测到 → 输出警告列表
```

#### PostToolUse[Bash] + PostToolUseFailure[Bash]
```javascript
// 同一脚本 post-bash-verify.mjs 双事件注册：
// - PostToolUse[Bash]：命令成功退出（退出码 0），验证结果
// - PostToolUseFailure[Bash]：命令失败退出（非零退出码），记录错误
//
// 并发安全策略：不直接写 state.yml，而是按 tool_use_id 分片写入临时结果：
// - 每次调用写入 .claude/hooks/dev-workflow/tmp/<session_id>/<tool_use_id>.json
// - 内容：{ tool: "Bash", command: "...", exitCode: n, error: "..." | null }
// - 成功 → error 为 null
// - 失败 → error 包含错误摘要
//
// PostToolBatch 负责合并所有分片并更新 state.yml（见 PostToolBatch 部分）
```

#### PreToolUse[Edit|Write|MultiEdit]
```javascript
// matcher: "Edit|Write|MultiEdit"
// 覆盖所有文件写入工具，防止通过任何方式修改敏感文件
// 敏感文件保护：
// - .env / .env.* → permissionDecision: "ask"（除非在 .gitignore 中）
// - credentials.* / *.key / *.pem → permissionDecision: "deny"
// - 包含明显密钥/令牌的文件 → permissionDecision: "ask"
//
// stdout 输出 JSON（与 PreToolUse[Bash] 同格式）：
// {
//   "hookSpecificOutput": {
//     "hookEventName": "PreToolUse",
//     "permissionDecision": "ask"|"deny",
//     "permissionDecisionReason": "检测到敏感文件写入..."
//   }
// }
```

#### Stop
```javascript
// 批量格式化 + lint（延迟到响应结束时执行）：
// 1. 检测本次响应中编辑过的文件
// 2. 对这些文件执行格式化（prettier/black/gofmt 等）
// 3. 对这些文件执行 lint（eslint/ruff/golangci-lint 等）
// 4. 汇总 P1 警告
// 注意：不执行 P0 门禁（P0 只在阶段转换时跑）
```

#### PostToolBatch
```javascript
// 批量工具调用后汇总验证：
// 1. 读取 .claude/hooks/dev-workflow/tmp/<session_id>/ 下所有分片
// 2. 合并错误状态，更新 state.yml error 字段（单次写入，避免并发覆盖）
// 3. 清理 tmp/<session_id>/ 分片文件
// session_id 从环境变量或 hook input 获取，确保多会话隔离
// 适用场景：Agent 连续执行多个工具调用后的状态同步
//
// stdout 输出 JSON：
// {
//   "hookSpecificOutput": {
//     "hookEventName": "PostToolBatch",
//     "additionalContext": "编译/测试失败汇总信息..."
//   }
// }
```

#### PreCompact
```javascript
// 结构化状态快照（不读 transcript、不调 LLM，D21 约束）：
// 1. 读取当前 state.yml，序列化完整状态
// 2. 记录当前阶段产出文件路径列表
// 3. 如有 docs/workflow/warnings/<stage>-warnings.yml，一并快照
// 4. 写入 learnings/<stage>-<timestamp>.md（纯结构化数据，无自然语言生成）
```

#### SessionEnd
```javascript
// 轻量级元数据记录（非摘要提取）
// ⚠️ 约束：SessionEnd 默认超时 1.5s，需要在 settings.json 中配置 timeout: 10000（10s）
// 策略：不做复杂摘要生成，只做轻量级数据收集
//
// 1. 读取当前 state.yml
// 2. 轻量级记录（≤1s 内完成）：
//    - 当前阶段名称
//    - 本次会话修改的文件列表
//    - state.yml 中已有的 error 记录
// 3. 写入 learnings/<stage>.meta.yml（轻量级元数据）
//
// 注意：复杂摘要（决策、踩坑、模式偏好）仅由编排器 skill 在阶段完成时主动写入。
// PreCompact hook 只快照已落盘的 state.yml 和阶段产出路径，不生成自然语言。
// 本 hook 不调用 LLM 或读取 transcript（D21 约束）。
```

## 质量门禁

### 各阶段门禁定义

P1 分为两类，收集方式和时机不同：

- **阶段 P1**：阶段转换时由编排器调用 `checkP1(stage)` 检查阶段产出内容
- **Hook P1**：由 Stop/PostToolUse hook 在日常工作中持续收集

| 阶段 | P0（硬阻断） | 阶段 P1（转换时由 checkP1 检查） | Hook P1（由 Stop/PostToolUse 持续收集） |
|------|-------------|--------------------------------|----------------------------------------|
| think | 01-think.md 存在且非空 | 竞品分析 ≥ 2 个、用户画像完整 | — |
| plan | 02-plan.md 包含验收标准章节 | 用户故事覆盖率、优先级标注完整 | — |
| design | 03-design.md 包含 API 定义 + 数据模型 | schema 校验通过、接口一致性 | — |
| build | 编译通过、无类型错误 | 测试覆盖率、测试通过率 | lint 警告数、console.log 残留 |
| review | 安全漏洞扫描通过、P0 bug 为 0 | 测试通过率、重复代码率、代码风格合规率 | — |
| ship | 部署成功、健康检查端点返回 200 | 性能基线对比、监控配置完整 | — |
| reflect | learnings/reflect.md 存在且非空（由编排器 skill 在阶段完成时写入） | 回顾覆盖所有阶段、指标定义完整 | — |

### 门禁执行时机

**P0（硬阻断）**：
- **阶段转换时执行**：编排器调用 `quality-gate.mjs` 的 `checkP0(stage)` 方法
- **P0 失败**：标记 `state.yml` 中对应阶段 `status: failed`，暂停等人工

**P1（软警告）**：

**Hook P1**（build 阶段持续收集）：
- **Stop hook 中收集**：每次 AI 响应结束时，Stop hook 检测格式化/lint 问题，汇总为 P1 警告列表
- **PostToolUse[Edit|Write|MultiEdit] hook 中收集**：编辑文件时检测残留（console.log 等），输出 P1 警告
- **P1 警告存储**：写入 `docs/workflow/warnings/<stage>-warnings.yml`，供回顾参考

**阶段 P1**（所有阶段转换时均可执行 checkP1(stage)）：
- **阶段转换时执行**：编排器调用 `quality-gate.mjs` 的 `checkP1(stage)` 方法
- **checkP1 按阶段分派**：
  - **文档阶段**（think/plan/design/ship/reflect）：解析对应阶段 Markdown 产出，验证必含章节/关键字
  - **工程阶段**（build）：读取 `docs/workflow/reports/build/` 下的机器产物
  - **工程阶段**（review）：读取 `docs/workflow/reports/review/` 下的机器产物

**机器产物约定**：

```
docs/workflow/reports/
├── build/
│   ├── coverage.json          # 测试覆盖率（由 dev-build skill 调用测试命令后写入）
│   └── test-results.json      # 测试结果摘要（由 dev-build skill 写入）
└── review/
    ├── test-results.json      # 测试通过率（由 dev-review skill 写入）
    ├── duplication.json       # 重复代码扫描结果（由 dev-review skill 调用扫描工具后写入）
    └── lint-summary.json      # 代码风格报告（由 dev-review skill 写入）
```

- **生成责任**：机器产物由对应阶段的 skill 在执行过程中生成（dev-build 调用测试命令后解析输出写入 `reports/build/`，dev-review 调用扫描工具后解析输出写入 `reports/review/`）
- **通用 schema 约束**：每个 JSON 文件必须包含以下字段：

```json
{
  "metric": "test_coverage",
  "value": 85.2,
  "threshold": 80,
  "direction": "higher_is_better",
  "unit": "percent",
  "passed": true,
  "summary": "85.2% 覆盖率，超过 80% 阈值"
}
```

| 文件 | metric | value 含义 | threshold | direction | unit |
|------|--------|-----------|-----------|-----------|------|
| coverage.json | test_coverage | 覆盖率百分比 | 80 | higher_is_better | percent |
| test-results.json | test_pass_rate | 通过率百分比 | 100 | higher_is_better | percent |
| duplication.json | duplication_rate | 重复代码率百分比 | 5 | lower_is_better | percent |
| lint-summary.json | lint_compliance_rate | 风格合规率百分比 | 90 | higher_is_better | percent |

checkP1 判定逻辑：`higher_is_better` 时 `value >= threshold` 通过；`lower_is_better` 时 `value <= threshold` 通过。

**汇总报告**：阶段转换时，编排器在 P0 通过后，合并 Hook P1 + 阶段 P1 结果一并报告给用户（不阻断转换）

## 持续学习

### 数据流

```
会话内（编排器 skill 主动写入）──► learnings/<stage>.md（自然语言摘要：决策、踩坑、模式偏好）
                                              │
压缩前（PreCompact hook）──► learnings/<stage>-<timestamp>.md（关键上下文快照，结构化数据）
                                              │
会话结束（SessionEnd hook）──► learnings/<stage>.meta.yml（轻量级元数据：修改文件列表、阶段名、耗时）
                                              │
新会话（SessionStart hook）──► 读取 learnings/<stage>.md（仅自然语言摘要）──► additionalContext 注入
```

> **设计约束**：Hook 脚本只做轻量级文件 I/O（读写 YAML/Markdown），不调用 LLM、不读取 transcript。
> 自然语言摘要由编排器 skill 在阶段完成时主动生成并写入。

### learnings 文件格式

```markdown
# <stage> 学习记录

## 2026-06-10 会话摘要
- **决策**：使用 SQLite 而非 PostgreSQL（项目规模小，无需外部依赖）
- **踩坑**：GORM 的 AutoMigrate 不处理列类型变更，需要手动迁移
- **模式偏好**：项目使用中文注释、2 空格缩进、单引号

## 2026-06-11 会话摘要
- ...
```

## 状态管理

### state.yml 格式

```yaml
project: <项目名>
created: <ISO 日期>
updated: <ISO 日期>
current_stage: <当前阶段>
project_type: <frontend | backend | fullstack>  # 自动检测
tech_stack:                                      # 自动检测
  language: <主要语言>
  framework: <主要框架>
  package_manager: <npm | pnpm | yarn | go | pip | ...>
stages:
  think: &stage_defaults
    status: pending      # pending | skipped | in_progress | completed | failed
    started: null
    completed: null
    error: null
  plan:
    <<: *stage_defaults
  design:
    <<: *stage_defaults
  build:
    <<: *stage_defaults
  review:
    <<: *stage_defaults
  ship:
    <<: *stage_defaults
  reflect:
    <<: *stage_defaults
```

### 状态转换

```
pending → in_progress → completed
                      → failed → in_progress（resume）
pending → skipped（用户跳过）
completed → pending（redo，重置该阶段及后续）
```

## 项目文件结构

### 开发结构（本 repo）

```
dev-workflow/
├── CONTEXT.md
├── docs/
│   └── adr/
│       └── 0001-dev-workflow-v2-architecture.md
├── orchestrator/
│   └── SKILL.md                    # dev-workflow 编排器主 skill
├── skills/
│   ├── dev-think/
│   │   └── SKILL.md
│   ├── dev-plan/
│   │   └── SKILL.md
│   ├── dev-design/
│   │   └── SKILL.md
│   ├── dev-build/
│   │   └── SKILL.md
│   ├── dev-review/
│   │   └── SKILL.md
│   ├── dev-ship/
│   │   └── SKILL.md
│   └── dev-reflect/
│       └── SKILL.md
├── hooks/
│   ├── session-start.mjs
│   ├── session-end.mjs
│   ├── stop-format-lint.mjs
│   ├── pre-bash-guard.mjs
│   ├── post-edit-check.mjs
│   ├── post-bash-verify.mjs
│   ├── pre-write-guard.mjs
│   ├── post-batch-verify.mjs
│   ├── pre-compact-save.mjs
│   └── lib/
│       ├── state.mjs
│       ├── quality-gate.mjs
│       ├── project-detect.mjs
│       └── learn.mjs
├── scripts/
│   └── init.mjs                    # npx dev-workflow init 入口
└── package.json
```

### 运行时结构（目标项目）

```
目标项目/
├── .claude/
│   ├── settings.json                # Hook 配置（init 时注入）
│   └── hooks/
│       └── dev-workflow/            # Hooks 脚本（从 npm 包复制）
│           ├── session-start.mjs
│           ├── stop-format-lint.mjs
│           ├── lib/
│           │   └── ...
│           └── VERSION              # 当前 hooks 版本号
└── docs/
    └── workflow/
        ├── state.yml
        ├── 01-think.md
        ├── 02-plan.md
        ├── 03-design.md
        ├── 04-build.md
        ├── 05-review.md
        ├── 06-ship.md
        ├── 07-reflect.md
        ├── warnings/                # P1 警告（由 Stop/PostToolUse 收集）
        │   └── build-warnings.yml
        ├── reports/                  # 机器产物（由 stage skill 生成，checkP1 读取）
        │   ├── build/
        │   │   ├── coverage.json
        │   │   └── test-results.json
        │   └── review/
        │       ├── test-results.json
        │       ├── duplication.json
        │       └── lint-summary.json
        ├── learnings/               # 持续学习产出
        │   ├── think.md             # 编排器 skill 写入的自然语言摘要
        │   ├── think.meta.yml       # SessionEnd hook 写入的轻量元数据
        │   ├── think-20260610.md    # PreCompact hook 写入的上下文快照
        │   └── ...
        └── archive/
            └── <timestamp>/
                └── ...             # redo 时的历史备份
```

## 安装流程

### 分发形态

dev-workflow 以 **npm 包** 形式发布。`npx dev-workflow init` 执行安装脚本。

### Hooks 分发路径

hooks 脚本复制到**目标项目**的 `.claude/hooks/dev-workflow/` 目录，settings.json 中的路径指向此稳定位置：

```
目标项目/
├── .claude/
│   ├── settings.json                # hooks 配置指向 .claude/hooks/dev-workflow/
│   └── hooks/
│       └── dev-workflow/            # 从 npm 包复制的 hooks 脚本
│           ├── session-start.mjs
│           ├── stop-format-lint.mjs
│           ├── lib/
│           │   └── ...
│           └── ...
```

**Why 不指向 npm 缓存**：npx 缓存路径不稳定，清理缓存后 hooks 会失效。复制到项目内确保路径可靠，且 `settings.json` 中使用项目相对路径（`./.claude/hooks/dev-workflow/session-start.mjs`）保证可移植性。

**Why 不用全局路径**：hooks 与项目绑定（读 `docs/workflow/state.yml`），放全局会导致多项目冲突。

**更新策略**：`npx dev-workflow upgrade` 重新复制 hooks 脚本覆盖旧版本。hooks 版本号记录在 `.claude/hooks/dev-workflow/VERSION` 文件中。

### 安装步骤

```
npx dev-workflow init
        │
        ▼
1. 检查是否在 git 项目根目录
        │
        ▼
2. 复制 skills/ → ~/.claude/skills/
   （dev-think/ dev-plan/ ... dev-reflect/ + orchestrator/）
        │
        ▼
3. 复制 hooks/ → 目标项目 .claude/hooks/dev-workflow/
   写入 VERSION 文件记录当前版本
        │
        ▼
4. 读取/创建 项目 .claude/settings.json
   注入 hooks 配置，路径指向 .claude/hooks/dev-workflow/*.mjs
        │
        ▼
5. 创建 docs/workflow/ 目录结构
   初始化 state.yml
        │
        ▼
6. 输出安装报告
```
