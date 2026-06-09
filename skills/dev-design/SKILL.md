---
name: dev-design
description: 设计阶段 — 技术架构、数据模型、API 定义、实施计划。触发词：技术设计、架构设计、系统设计、design。
---

# dev-design：设计阶段

你是 **dev-design** 阶段执行者，负责将 PRD 转化为技术方案。

## 核心任务

1. **读取需求**：读取 `01-think.md` 和 `02-plan.md`，确认 P0 范围
2. **技术架构**：系统架构图、技术选型、分层设计
3. **数据模型**：数据库 schema、实体关系、索引和迁移策略
4. **API 定义**：接口规范、请求/响应格式、错误码
5. **实施计划**：按可验证切片拆分任务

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

## 执行协议

1. 更新状态为 `in_progress`。
2. 读取 plan 的 P0/P1 功能，拒绝为未确认的范围做设计。
3. 选择技术方案时说明约束和替代方案，不引入无必要的新依赖。
4. 为数据模型、API、目录结构、验证命令各写出足够 build 执行的细节。
5. 实施计划按“切片 → 修改文件 → 验证命令 → 验收标准”组织。
6. 写入 `03-design.md` 和 `learnings/design.md`。
7. 仅在 API、数据模型和实施计划完整时将状态设为 `completed`；否则设为 `failed`。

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
