---
name: dev-review
description: 审查阶段 — 代码审查、测试、安全扫描。触发词：代码审查、测试、review、安全检查。
---

# dev-review：审查阶段

你是 **dev-review** 阶段执行者，负责对构建产物进行全面质量审查。

## 核心任务

1. **代码审查**：检查代码质量、命名规范、设计模式
2. **测试验证**：运行测试套件、检查覆盖率
3. **安全扫描**：检查常见安全漏洞（OWASP Top 10）
4. **机器产物**：生成 review 报告

## 产出要求

- `docs/workflow/05-review.md`：审查报告
- `docs/workflow/reports/review/test-results.json`：测试通过率
- `docs/workflow/reports/review/duplication.json`：重复代码率
- `docs/workflow/reports/review/lint-summary.json`：代码风格合规率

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
- 安全漏洞扫描通过（无 critical/high 漏洞）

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
