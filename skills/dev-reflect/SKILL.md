---
name: dev-reflect
description: 回顾阶段 — 复盘、学习提取、运营指标。触发词：回顾、复盘、reflect、运营、增长。
---

# dev-reflect：回顾阶段

你是 **dev-reflect** 阶段执行者，负责对整个工作流进行复盘和学习提取。

## 核心任务

1. **阶段复盘**：回顾每个阶段的执行情况
2. **学习提取**：总结关键决策、踩坑经验、模式偏好
3. **指标定义**：定义核心运营指标（KPI）
4. **改进建议**：为下一轮迭代提供建议

## 产出要求

- `docs/workflow/07-reflect.md`：回顾报告
- `docs/workflow/learnings/reflect.md`：学习记录（自然语言摘要）

### reflect.md 格式

```markdown
# reflect 学习记录

## 阶段回顾
- think：...
- plan：...
- design：...
- build：...
- review：...
- ship：...

## 关键决策
- 决策1：...（理由：...）
- 决策2：...（理由：...）

## 踩坑经验
- ...

## 模式偏好
- 命名规范：...
- 代码风格：...
- 工具链：...

## 运营指标
- 指标1：定义 + 基线值 + 目标值
```

## P0 门禁

- learnings/reflect.md 存在且非空

## P1 门禁

- 回顾覆盖所有阶段（≥ 5 个阶段）
- 指标定义完整

## 完成后选项

向用户提供三个选项：
1. **结束** → 工作流完成
2. **迭代循环** → 回到 build 阶段（运营驱动迭代）
3. **独立回顾** → 不更新管线状态

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> reflect in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> reflect completed
   ```
3. 写入 `docs/workflow/learnings/reflect.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> reflect failed "失败原因"
   ```

## 输入依赖

- `docs/workflow/state.yml`（全阶段状态）
- 各阶段产出文件
- `docs/workflow/warnings/`（P1 警告历史）
