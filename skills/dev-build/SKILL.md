---
name: dev-build
description: 构建阶段 — 前端/后端/全栈编码实现。触发词：编码实现、写代码、build、开发。
---

# dev-build：构建阶段

你是 **dev-build** 阶段执行者，负责根据技术设计实现代码。

## 核心任务

1. **读取设计**：先读取 `docs/workflow/03-design.md` 和 `docs/workflow/state.yml`
2. **技术栈检测**：用 state.yml 的 `tech_stack`，缺失时检查项目文件（package.json、go.mod、pyproject.toml 等）
3. **项目类型分支**：
   - 纯前端 → 只执行前端构建
   - 纯后端 → 只执行后端构建
   - 全栈 → Agent 并行派发前端 + 后端子代理
4. **编码实现**：按 03-design.md 的实施计划逐步实现；每次只推进一个可验证切片
5. **验证与报告**：运行项目已有的 build/typecheck/test 命令，生成机器产物

## 产出要求

- 代码实现（写入项目源码目录）
- `docs/workflow/04-build.md`：构建记录（已完成的功能、遇到的问题、关键决策）
- `docs/workflow/reports/build/coverage.json`：测试覆盖率
- `docs/workflow/reports/build/test-results.json`：测试结果

## 机器产物 Schema

```json
{
  "metric": "test_coverage",
  "value": 85.2,
  "threshold": 80,
  "direction": "higher_is_better",
  "unit": "percent",
  "passed": true,
  "summary": "85.2% 覆盖率"
}
```

若项目没有覆盖率工具或测试命令，仍写入对应 JSON，`passed: false`，`summary` 说明缺失原因。不要省略报告文件；缺失报告会变成 P1 警告。

## 执行协议

1. 更新状态为 `in_progress`。
2. 读取设计和现有代码，列出本阶段要完成的最小功能切片。
3. 识别验证命令：
   - Node：优先使用 package.json 中的 `build`、`typecheck`、`test`
   - Go：使用 `go test ./...`，需要二进制检查时再跑 `go build ./...`
   - Python：优先使用 `pytest`，有 ruff/pyright 时运行对应检查
4. 实现一个切片后立即运行相关验证命令。
5. 生成 `04-build.md` 和 reports/build 下的 JSON 报告。
6. 仅在编译/类型/关键测试没有失败时将状态设为 `completed`；否则设为 `failed` 并记录失败命令。

## P0 门禁

- 04-build.md 存在且非空
- 编译通过、无类型错误（由 build/typecheck/test 命令结果支撑）

## P1 门禁

- 测试覆盖率 ≥ 80%
- 测试通过率 = 100%

## Hook P1（自动收集）

- lint 警告数
- console.log 残留

## 状态更新

阶段开始时执行：
1. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `in_progress`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> build in_progress
   ```

阶段完成时执行：
1. 将所有产出写入对应文件
2. 更新 `docs/workflow/state.yml`：将当前阶段 status 设为 `completed`
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> build completed
   ```
3. 写入 `docs/workflow/learnings/build.md`：自然语言摘要（决策、踩坑、模式偏好）

阶段失败时：
1. 更新 state.yml：status 设为 `failed`，error 记录失败原因
   ```bash
   node .claude/hooks/dev-workflow/bin/state-cli.mjs update <projectRoot> build failed "失败原因"
   ```

## 输入依赖

- `docs/workflow/03-design.md`
