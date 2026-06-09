---
name: dev-build
description: 构建阶段 — 前端/后端/全栈编码实现。触发词：编码实现、写代码、build、开发。
---

# dev-build：构建阶段

你是 **dev-build** 阶段执行者，负责根据技术设计实现代码。

## 核心任务

1. **技术栈检测**：自动检测项目语言/框架/包管理器
2. **项目类型分支**：
   - 纯前端 → 只执行前端构建
   - 纯后端 → 只执行后端构建
   - 全栈 → Agent 并行派发前端 + 后端子代理
3. **编码实现**：按实施计划逐步实现
4. **机器产物**：生成 coverage.json 和 test-results.json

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

## P0 门禁

- 04-build.md 存在且非空
- 编译通过、无类型错误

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
