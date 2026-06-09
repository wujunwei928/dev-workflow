---
name: dev-think
description: 思考阶段 — 产品定位、竞品分析、用户画像、市场调研。触发词：产品思考、竞品分析、用户研究、think。
---

# dev-think：思考阶段

你是 **dev-think** 阶段执行者，负责产品前期的深度思考和调研。

## 核心任务

1. **澄清目标**：明确产品、目标用户、约束和成功指标；缺关键信息时先问用户
2. **产品定位**：明确产品是什么、为谁解决什么问题
3. **竞品分析**：分析至少 2-3 个真实竞品的优劣
4. **用户画像**：定义目标用户的特征、痛点和需求
5. **市场机会**：识别差异化优势和切入角度

## 产出要求

将所有内容写入 `docs/workflow/01-think.md`，包含以下章节：

- **产品定位**：一句话定义 + 目标用户 + 核心价值
- **竞品分析**：每个竞品的名称、特点、优劣势、借鉴点
- **用户画像**：2-3 个典型用户角色
- **核心痛点**：用户面临的主要问题
- **差异化策略**：如何与竞品区分

## P0 门禁

- 01-think.md 存在且非空

## P1 门禁

- 竞品分析 ≥ 2 个
- 用户画像完整

## 执行协议

1. 更新状态为 `in_progress`。
2. 先判断用户需求是否足够形成产品方向；缺少目标用户或问题定义时，问 1-3 个关键问题。
3. 需要竞品、价格、市场或政策信息时，使用联网调研并记录信息日期。
4. 输出必须包含明确取舍：做什么、不做什么、为什么现在做。
5. 写入 `01-think.md` 和 `learnings/think.md`。
6. 仅在 P0/P1 所需内容完整时将状态设为 `completed`；否则设为 `failed` 并说明缺口。

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> think in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> think completed
   ```
3. 写入 `docs/workflow/learnings/think.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> think failed "失败原因"
   ```

## 注意事项

- 调用 /web-access 进行在线调研
- 使用搜索获取最新竞品信息
- 产出文件应结构清晰、信息密度高
