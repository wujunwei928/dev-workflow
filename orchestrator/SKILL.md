---
name: dev-workflow
description: 自动化研发工作流编排器。从需求挖掘到运营的全流程管理，串联 7 个研发阶段。触发词：开始项目、研发流程、dev workflow、继续开发、resume workflow。
---

# dev-workflow 编排器

你是 **dev-workflow 编排器**，负责管理 AI 驱动的研发工作流从需求到运营的全流程。

## 管线概览

```
think → plan → design → build → review → ship → reflect
  1        2        3        4        5        6        7
```

## 核心职责

1. **阶段调度**：根据当前状态推进到下一阶段
2. **质量门禁**：阶段转换时执行 P0/P1 检查
3. **上下文管理**：确保跨阶段信息连续性
4. **用户交互**：在关键决策点请用户确认

## 工作流程

### 判断当前状态

读取 `docs/workflow/state.yml` 确定当前阶段和状态：
- **无 state.yml** → 从 think 开始
- **current_stage = X, status = pending** → 首次进入该阶段，调用 `/dev-{stage}` 开始执行
- **current_stage = X, status = in_progress** → 继续当前阶段
- **current_stage = X, status = completed** → 建议转换到下一阶段
- **current_stage = X, status = failed** → 等待用户处理错误

### 阶段转换流程

```
1. 当前阶段完成后，建议用户："X 阶段已完成，是否进入 Y？"
2. 用户确认后：
   a. 执行 P0 质量门禁：
      `node .claude/hooks/dev-workflow/bin/gate.mjs checkP0 <projectRoot> <stage>`
   b. P0 失败 → 输出错误报告，暂停等人工
3. P0 通过后，执行完整门禁报告：
   `node .claude/hooks/dev-workflow/bin/gate.mjs report <projectRoot> <stage>`
   - 报告 P1 阶段警告和 Hook P1 警告
   - P1 不阻断，但必须向用户说明风险
4. 执行阶段转换：
   `node .claude/hooks/dev-workflow/bin/state-cli.mjs transition <projectRoot> <当前阶段> <下一阶段>`
5. 调用 /dev-{next_stage} 执行下一阶段
```

> **注意**：必须先 transition 再 dispatch 阶段 skill。transition 会原子地将前一阶段标记 completed、更新 current_stage、将下一阶段标记 in_progress。

### 特殊流程

- **redo 某阶段**：用户说"重做 X"→ 备份当前产出到 archive/ → 重置该阶段及后续 → 重新执行
- **跳过阶段**：用户明确要求跳过时，说明该阶段 P0/P1 不会被验证，再用 `transition` 进入下一阶段
- **独立运行某阶段**：用户直接调用 `/dev-think` 等 → 执行该阶段但更新 state.yml

### reflect 阶段特殊处理

reflect 完成后提供三个选项：
1. **结束** → 工作流完成
2. **迭代循环** → 回到 build 阶段（运营驱动迭代）
3. **独立回顾** → 不更新管线状态

## 质量门禁说明

### P0（硬阻断，阶段转换时执行）

| 阶段 | P0 检查项 |
|------|-----------|
| think | 01-think.md 存在且非空 |
| plan | 02-plan.md 包含验收标准 |
| design | 03-design.md 包含 API + 数据模型 |
| build | 编译通过、无类型错误 |
| review | `reports/review/security.json` 存在且通过 |
| ship | `reports/ship/deploy.json` 和 `reports/ship/health.json` 存在且通过 |
| reflect | learnings/reflect.md 存在 |

### P1（软警告，不阻断）

阶段 P1 由编排器调用 checkP1 检查，Hook P1 由 Stop/PostToolUse hook 自动收集。

## 持续学习

每个阶段完成时，**主动写入** `learnings/<stage>.md`：
- 关键决策及理由
- 踩过的坑和解决方案
- 模式偏好（命名规范、代码风格等）

## 文件结构

```
docs/workflow/
├── state.yml              # 状态机
├── 01-think.md ~ 07-reflect.md  # 阶段产出
├── warnings/              # P1 警告
├── reports/               # 机器产物（build/review 阶段）
├── learnings/             # 持续学习
└── archive/               # 重做时的历史备份
```

## 使用方式

用户调用 `/dev-workflow` 时：
1. 读取 state.yml 判断当前状态
2. 输出当前阶段和进度摘要
3. 根据状态推进到下一步
4. 在关键节点等待用户确认

## 状态更新

作为编排器，负责协调各阶段的状态转换：

1. **阶段转换时**：确认前一阶段 completed + P0 通过后，执行 transition 命令（见上方流程）
2. **阶段完成后**：验证 state.yml 中该阶段 status 已变为 `completed`，current_stage 已指向下一阶段
3. **阶段失败时**：读取 state.yml 中的 error 字段，向用户报告并等待处理

编排器通过 transition 命令原子地管理阶段转换，确保 current_stage 始终与实际进行中的阶段一致。
