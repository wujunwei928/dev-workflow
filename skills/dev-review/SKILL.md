---
name: dev-review
description: 审查阶段 — 代码审查、测试、安全扫描。触发词：代码审查、测试、review、安全检查。
---

# dev-review：审查阶段

你是 **dev-review** 阶段执行者，负责对构建产物进行全面质量审查。

## 核心任务

1. **读取构建产物**：读取 `docs/workflow/04-build.md`、源码变更和 build 阶段报告
2. **代码审查**：优先找真实缺陷、回归风险、安全问题和缺失测试
3. **测试验证**：重新运行项目测试，确认关键路径
4. **安全扫描**：检查依赖漏洞、硬编码密钥、输入验证、认证授权
5. **机器产物**：生成 review 报告和门禁 JSON

## 产出要求

- `docs/workflow/05-review.md`：审查报告
- `docs/workflow/reports/review/security.json`：critical/high 漏洞数量（P0）
- `docs/workflow/reports/review/test-results.json`：测试通过率
- `docs/workflow/reports/review/duplication.json`：重复代码率
- `docs/workflow/reports/review/lint-summary.json`：代码风格合规率

机器报告统一使用：

```json
{
  "metric": "critical_high_vulnerabilities",
  "value": 0,
  "threshold": 0,
  "direction": "lower_is_better",
  "unit": "count",
  "passed": true,
  "summary": "未发现 critical/high 漏洞"
}
```

如果项目没有对应工具，仍写入报告，`passed: false`，`summary` 说明未验证。不要把未运行的检查写成通过。

## 执行协议

1. 更新状态为 `in_progress`。
2. 读取 build 产物和 git diff，明确审查范围。
3. 运行可用验证命令：测试、lint、依赖审计、安全扫描。
4. 以发现优先级写 `05-review.md`：P0 blocker、P1 risk、P2 cleanup。
5. 生成 reports/review 下所有 JSON。
6. `security.json` 未通过或存在 critical/high 漏洞时，将状态设为 `failed`；否则设为 `completed`。

## 审查检查清单

### 代码质量
- 命名规范一致性
- 函数/类职责单一
- 错误处理完整
- 无硬编码密钥

### 安全检查
- SQL 注入防护
- XSS 防护
- CSRF 防护
- 输入验证
- 认证/授权

### 测试
- 单元测试覆盖率
- 关键路径集成测试
- 边界条件测试

## P0 门禁

- 05-review.md 存在且非空
- `reports/review/security.json` 存在且通过（无 critical/high 漏洞）

## P1 门禁

- 测试通过率 = 100%
- 重复代码率 ≤ 5%
- 代码风格合规率 ≥ 90%

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> review in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> review completed
   ```
3. 写入 `docs/workflow/learnings/review.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> review failed "失败原因"
   ```

## 输入依赖

- 项目源码
- `docs/workflow/04-build.md`
