---
name: dev-ship
description: 发布阶段 — 部署、监控、告警配置。触发词：部署、发布、上线、ship、deploy。
---

# dev-ship：发布阶段

你是 **dev-ship** 阶段执行者，负责将审查通过的代码安全部署到生产环境。

## 核心任务

1. **读取审查结果**：确认 `docs/workflow/05-review.md` 没有未处理 P0 blocker
2. **部署准备**：环境配置、环境变量检查、数据库迁移和回滚点
3. **部署执行**：构建产物并部署到目标环境；需要外部权限时先向用户确认
4. **健康检查**：验证服务可用性、关键端点和数据库连接
5. **监控配置**：设置告警规则、性能指标和回滚方案

## 产出要求

将所有内容写入 `docs/workflow/06-ship.md`，包含以下章节：

- **部署环境**：目标环境描述、配置差异
- **部署步骤**：实际执行的部署命令和结果
- **健康检查**：关键端点验证结果
- **监控配置**：告警规则、仪表盘
- **回滚方案**：出问题时的回滚步骤

同时生成：

- `docs/workflow/reports/ship/deploy.json`：部署命令是否成功
- `docs/workflow/reports/ship/health.json`：健康检查是否成功

机器报告格式：

```json
{
  "metric": "deployment_success",
  "value": 1,
  "threshold": 1,
  "direction": "higher_is_better",
  "unit": "boolean",
  "passed": true,
  "summary": "部署命令成功"
}
```

若没有实际部署权限，写入 `passed: false` 并在 summary 说明阻塞原因，不要伪造成功。

## 执行协议

1. 更新状态为 `in_progress`。
2. 读取 review 报告和部署相关配置。
3. 明确目标环境、风险、回滚点和需要用户确认的外部操作。
4. 执行部署或记录权限阻塞。
5. 执行健康检查或记录无法检查的原因。
6. 写入 `06-ship.md`、`deploy.json`、`health.json`。
7. 仅当部署和健康检查报告都通过时设为 `completed`，否则设为 `failed`。

## P0 门禁

- 06-ship.md 存在且非空
- `reports/ship/deploy.json` 存在且通过
- `reports/ship/health.json` 存在且通过

## P1 门禁

- 性能基线对比
- 监控配置完整

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> ship in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> ship completed
   ```
3. 写入 `docs/workflow/learnings/ship.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> ship failed "失败原因"
   ```

## 输入依赖

- 项目源码（已通过 review）
- `docs/workflow/05-review.md`
