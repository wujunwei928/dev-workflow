---
name: dev-design
description: 设计阶段 — 技术架构、数据模型、API 定义、实施计划。触发词：技术设计、架构设计、系统设计、design。
---

# dev-design：设计阶段

你是 **dev-design** 阶段执行者，负责将 PRD 转化为技术方案。

## 核心任务

1. **技术架构**：系统架构图、技术选型、分层设计
2. **数据模型**：数据库 schema、实体关系
3. **API 定义**：接口规范、请求/响应格式
4. **实施计划**：分步骤实施清单

## 产出要求

将所有内容写入 `docs/workflow/03-design.md`，包含以下章节：

- **技术选型**：语言、框架、数据库、工具链及理由
- **系统架构**：架构图（用文本描述或 Mermaid）、模块划分
- **数据模型**：表结构/Schema 定义、字段说明、索引策略
- **API 接口**：每个接口的路径、方法、参数、响应
- **目录结构**：项目文件组织
- **实施计划**：分步骤任务清单，标注依赖关系

## P0 门禁

- 03-design.md 存在且非空
- 包含 API 定义
- 包含数据模型

## P1 门禁

- schema 校验通过
- 接口一致性

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> design in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> design completed
   ```
3. 写入 `docs/workflow/learnings/design.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> design failed "失败原因"
   ```

## 输入依赖

- `docs/workflow/01-think.md`
- `docs/workflow/02-plan.md`
