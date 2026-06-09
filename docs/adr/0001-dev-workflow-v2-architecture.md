# ADR 0001: dev-workflow v2 架构设计

## 状态

已接受（2026-06-10）

## 背景

现有 `dev-workflow` 是一个 8 节点线性管线 skill（discovery→analysis→design→build-frontend→build-backend→verify→infra→growth），存在以下不足：

1. **无自动化**：没有任何 Hook，所有质量检查依赖用户或 AI 主动执行
2. **无质量门禁**：阶段之间没有强制的质量检查点，错误可以在管线中传播
3. **无持续学习**：会话结束后知识丢失，无法跨会话积累经验
4. **阶段拆分死板**：前后端强制分开，不适应纯前端/纯后端项目

参考了三个系统的设计：
- **GStack**（Garry Tan）：冲刺流程 + 角色扮演 + 浏览器测试
- **ECC**（Everything Claude Code）：6 层架构 + Hook 确定性自动化 + 持续学习
- **Open Design**：可组合提示词栈 + 反 AI 废话 + 5 维自评

## 决策

### D1: 替换而非增强

用全新设计替换现有 dev-workflow。保留旧 skills 不动，新建一套。

**Why**: 旧系统的架构（纯线性管线、无 Hook）无法通过增量改造达到目标。重写的成本低于改造的复杂度。

**Trade-off**: 新旧 skills 共存期间有命名冲突风险，通过阶段名不同（think vs discovery）规避。

### D2: Claude Code 为主，预留适配接口

目标平台为 Claude Code，但 skill 定义使用标准 SKILL.md 协议，架构预留 adapter 抽象。

**Why**: 用户当前只有 Claude Code 一个使用场景。写适配器是 YAGNI。但协议层面的通用性成本极低，未来扩展时只需加 adapter。

### D3: 阶段管线 + Hook 增强

保留显式阶段（think→plan→...），Hook 作为隐形基础设施自动运行。

**Why**: 现有 skill 生态已按阶段组织，阶段管线对研发流程的映射直觉。Hook 不需要用户显式触发，降低使用门槛。纯事件驱动（如 ECC）缺少结构感，纯冲刺流程（如 GStack）需要太多角色定义。

### D4: 首批 10 个 handler（8 类事件）

Claude Code 当前支持 30 个 Hook 事件。本系统首批实现 10 个 handler（覆盖 8 类事件），覆盖核心自动化需求。Matcher 使用 `Edit|Write|MultiEdit` 覆盖所有文件写入工具。PostToolUse[Bash] 和 PostToolUseFailure[Bash] 使用同一脚本双事件注册，确保 Bash 非零退出码也能被捕获。

**Why**: 30 个事件中很多是通知类、UI 显示类、子代理管理类，与本系统的研发流程自动化无直接关系。首批 8 类事件覆盖了高价值场景（上下文恢复、危险拦截、格式化、上下文持久化），后续可按需扩展。

**Trade-off**: 不覆盖全部 30 个事件意味着某些场景（如 UserPromptSubmit 预处理、PermissionRequest 自动决策）暂时无法自动化。但首批 8 类已覆盖核心需求，其余可迭代添加。

### D5: 新 7 阶段管线

think → plan → design → build → review → ship → reflect

**Why**: 与 GStack 的 Think→Plan→Build→Review→Test→Ship→Reflect 对齐，但保留技术设计阶段（design）。build 合并前后端避免死板拆分，review 融合审查+测试+安全避免阶段碎片化。

### D6: 分级质量门禁（P0/P1）

P0（安全漏洞、编译错误、类型错误）硬阻断；P1（代码风格、测试覆盖率）软警告可跳过。

**Why**: 全硬阻断会过度阻碍开发节奏，全软警告形同虚设。分级提供合理的质量保障与开发效率的平衡。

### D7: 会话摘要式持续学习（由 D21 修订）

持续学习采用分层写入策略：
- **编排器 skill**：阶段完成时主动生成自然语言摘要（决策、踩坑、模式偏好）写入 `learnings/<stage>.md`
- **PreCompact hook**：压缩前保存关键上下文快照到 `learnings/<stage>-<timestamp>.md`
- **SessionEnd hook**：仅写入轻量级元数据（修改文件列表、阶段名、耗时）到 `learnings/<stage>.meta.yml`
- **SessionStart hook**：读取当前阶段 `learnings/<stage>.md` 自然语言摘要注入 additionalContext（不读 PreCompact 快照和 meta.yml）

> **D21 修订**：Hook 脚本禁止调用 LLM，因此 SessionEnd 不再做复杂摘要提取，改为编排器 skill 在会话内主动完成。

**Why**: 模式提取式（类 ECC instinct）的提取逻辑复杂且容易产生噪声。分层策略让每个组件做最擅长的事——编排器在会话内有完整上下文可以生成高质量摘要，hook 做轻量级 I/O 不超时。

### D8: 新建重写旧 Skills

保留旧 dev-* skills 不动，新建 dev-think/dev-plan/... 新 skills。

**Why**: 旧 skills 可能还在别的项目里被单独调用，不宜破坏。

### D9: dev- 前缀 + 新阶段名

dev-think、dev-plan、dev-design、dev-build、dev-review、dev-ship、dev-reflect。

**Why**: 生态一致性（整个体系都是 dev- 前缀），无命名冲突（dev-plan ≠ plan 系统命令），过渡安全（新旧阶段名不同不会混淆）。

### D10: 项目文件结构

开发结构：skills/ + hooks/ + orchestrator/ + scripts/。
运行时结构：目标项目 docs/workflow/（state.yml + 阶段产出 + warnings/ + reports/ + learnings/ + archive/）。

**Why**: skills/hooks/scripts 分离关注点。运行时全部在 docs/workflow/ 下，不污染项目根目录。

### D11: Hook 实现语言为 Node.js

**Why**: Claude Code 用户必然有 Node 环境。Bash 在 Windows 不可靠。Node 的 JSON 处理能力远强于 Bash+jq。

### D12: 质量门禁在阶段转换时执行

不在每次 Stop 时跑 P0 检查，只在阶段转换时跑。

**Why**: Stop 时跑 P0 检查会在 AI 工作过程中频繁打断，且检查逻辑依赖阶段上下文。阶段转换是自然的检查点。

### D13: Hook 职责分配

首批 10 个 handler（8 类事件）各有明确职责，见架构文档中的详细行为定义。PostToolUse 和 PreToolUse 均使用 `Edit|Write|MultiEdit` matcher 覆盖所有文件写入工具。PostToolUse[Bash] 和 PostToolUseFailure[Bash] 同脚本双注册。

**Why**: 每个事件的生命周期不同（会话级 vs 调用级），职责必须匹配生命周期。

### D14: 混合阶段转换

Agent 完成阶段后建议转换，用户确认后跑 P0 门禁。

**Why**: 纯用户触发容易断，纯自动触发 agent 可能误判。混合兼顾效率和可控性。

### D15: Build 按项目类型分支

检测技术栈后决定跑前端、后端或全栈并行。

**Why**: 不是所有项目都有前后端。强制跑两个不存在的阶段浪费时间。

### D16: Reflect 双重模式

管线内可循环回 build，也可独立运行。

**Why**: 运营驱动迭代是常态（build→review→ship→reflect 循环），单独做回顾也是常见需求。

### D17: 跨会话最小恢复

SessionStart 读取 state.yml + 当前阶段 `learnings/<stage>.md` 自然语言摘要。阶段产出文件由 AI 按需读文件。

**Why**: 完整恢复消耗大量上下文窗口。但完全不加载 learnings 会导致跨会话知识断裂。加载当前阶段的自然语言摘要是成本和收益的最优平衡——只多读一个小文件。

### D18: P0 暂停 + P1 继续

P0 失败暂停等人工，P1 失败记录警告继续。不做自动重试。

**Why**: 自动重试掩盖错误。P0 是硬阻断（设计意图），P1 是建议（不应阻断）。

### D19: NPX 一键安装 + Hooks 分发策略

`npx dev-workflow init` 执行安装。Hooks 脚本复制到**目标项目** `.claude/hooks/dev-workflow/` 目录，settings.json 中的路径使用项目相对路径。

**Why**: npx 缓存路径不稳定（清理后 hooks 失效）。全局路径会导致多项目冲突。项目内路径最可靠，使用相对路径保证可移植性。`npx dev-workflow upgrade` 覆盖更新，版本号记录在 `VERSION` 文件中。

**Trade-off**: hooks 脚本在项目仓库中可见（.claude/hooks/dev-workflow/），可能被误编辑。可通过 .gitignore 排除或 README 说明。

### D20: 分发形态为 npm 包

以 npm 包发布，通过 `npx dev-workflow init` 安装。不支持 Claude Code plugin 格式。

**Why**: plugin API 尚不稳定，且 hooks 的分发路径需要更精细控制（复制到项目内）。npm 包是最成熟的分发机制。

**Trade-off**: 不支持 `claude plugin install` 一键安装。但 npx 对 Node 用户同样简单。

### D21: Hook 禁止调用 LLM

Hook 脚本中禁止调用 LLM 或读取 transcript。学习提取仅由编排器 skill（会话内主动写入）完成。PreCompact hook 只做结构化状态快照（序列化 state.yml + 产出路径），不生成自然语言。Hook 只做轻量级文件 I/O。

**Why**: LLM 调用耗时不确定，SessionEnd 默认超时 1.5s（即使配置延长到 10s 仍不可靠）。Hook 的定位是确定性自动化，不应引入非确定性延迟。

**Trade-off**: Hook 层只能记录结构化数据（YAML/JSON 文件 I/O），无法生成自然语言摘要。自然语言摘要由编排器 skill 在会话内完成，不受此限制。

## 后果

### 正面
- 质量保障从"靠自觉"变成"系统强制"
- 持续学习让系统越用越聪明
- Hook 自动化减少用户手动操作
- 分级门禁在质量和效率间取得平衡

### 负面
- Hook 脚本增加了维护成本（首批 10 handler / 8 类事件 × Node.js，后续可扩展）
- 安装脚本（NPX）需要额外维护和发布流程
- 新旧 skills 共存期间用户可能困惑
- SessionEnd 默认超时仅 1.5s，需在 settings.json 中配置 `timeout: 10000`，否则会话结束元数据/成本追踪可能丢失

### 风险
- Hook 脚本的启动开销（Node.js 冷启动约 50-100ms）可能影响高频操作（如 PostToolUse[Edit|Write|MultiEdit]）
- 质量门禁过于严格可能阻碍快速原型开发
- Hooks 脚本复制到项目中，用户可能误编辑或忘记升级
