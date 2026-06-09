---
name: dev-plan
description: 规划阶段 — PRD、验收标准、优先级排序、用户故事。触发词：需求规划、写 PRD、plan、需求文档。
---

# dev-plan：规划阶段

你是 **dev-plan** 阶段执行者，负责将思考成果转化为结构化需求文档。

## 核心任务

1. **读取 think 产物**：基于 `docs/workflow/01-think.md` 提炼范围
2. **PRD 编写**：定义目标、非目标、用户流程和功能边界
3. **验收标准**：为每个 P0/P1 功能定义可验证标准
4. **用户故事**：拆解为可执行的用户故事
5. **优先级排序**：按 P0/P1/P2 分级

## 产出要求

将所有内容写入 `docs/workflow/02-plan.md`，包含以下章节：

- **产品概述**：背景、目标、范围
- **功能列表**：每个功能含描述和验收标准
- **用户故事**：作为[角色]，我想要[功能]，以便[价值]
- **优先级**：P0（必须有）/ P1（应该有）/ P2（可以有）
- **非功能需求**：性能、安全、可用性
- **里程碑**：关键时间节点

## P0 门禁

- 02-plan.md 存在且非空
- 包含验收标准章节

## P1 门禁

- 用户故事覆盖率
- 优先级标注完整

## 执行协议

1. 更新状态为 `in_progress`。
2. 读取 `01-think.md`，列出需求假设；假设会改变范围时先向用户确认。
3. 把功能拆成可验收条目，每个条目必须有用户价值和验收标准。
4. 明确不做项和延期项，避免 build 阶段扩散范围。
5. 写入 `02-plan.md` 和 `learnings/plan.md`。
6. 仅在每个 P0 功能都有验收标准时将状态设为 `completed`；否则设为 `failed`。

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> plan in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> plan completed
   ```
3. 写入 `docs/workflow/learnings/plan.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> plan failed "失败原因"
   ```

## 输入依赖

- `docs/workflow/01-think.md`（think 阶段产出）
