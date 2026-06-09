# 项目上下文

## 术语表

### 项目定义
- **dev-workflow**（新一代）：替换旧版 8 节点线性管线的 AI 研发工作流系统。旧系统有 8 个 skill（discovery、analysis、design、build-frontend、build-backend、verify、infra、growth），新系统合并为 7 个阶段。核心增量：Hook 自动化、质量门禁、持续学习

### 参考系统
- **GStack**：Garry Tan 的虚拟工程团队，冲刺流程驱动（Think→Plan→Build→Review→Test→Ship→Reflect），23+ skills，角色扮演 + 浏览器测试
- **ECC**（Everything Claude Code）：AI 代理操作系统，6 层架构（Agents→Skills→Commands→Hooks→Rules→Ecosystem），64 agents + 261 skills + Hook 确定性自动化
- **Open Design**：设计治理系统，可组合提示词栈 + 5 维自评 + 反 AI 废话机制
- **Superpowers**：纪律性流程系统（14 skills），brainstorming → plan → execute → verify

### 核心概念
- **Hook 自动化**：基于工具事件（PreToolUse/PostToolUse/Stop 等）的确定性自动触发，不依赖 agent 的概率性激活
- **质量门禁**：在关键节点自动执行的检查（格式化、类型检查、安全扫描、测试覆盖等），不通过则阻断
- **持续学习**：从会话中自动提取模式、经验教训，持久化到跨会话可用的知识库

## 决策记录

- D1：替换现有 dev-workflow，不是增强。核心增量为 Hook 自动化 + 质量门禁 + 持续学习
- D2：目标平台为 Claude Code（主），架构预留 adapter 抽象，skill 定义格式保持通用性（标准 SKILL.md 协议）
- D3：工作流模型为阶段管线 + Hook 增强。保留显式阶段（discovery→analysis→...），Hook 作为隐形基础设施在管线之上自动运行质量门禁、格式化、上下文持久化等
- D4：首批实现 10 个 handler（覆盖 8 类事件，Claude Code 共支持 30 个）。高价值：SessionStart（上下文恢复/环境检测）、PreToolUse[Bash]（危险命令拦截）、Stop（批量格式化/lint）；中价值：PostToolUse[Edit|Write|MultiEdit]（残留检测）、PostToolUse[Bash]+PostToolUseFailure[Bash]（命令结果验证，同脚本双事件注册）、PostToolBatch（批量验证）、SessionEnd（轻量级学习元数据）；防护网：PreToolUse[Edit|Write|MultiEdit]（敏感文件保护）、PreCompact（上下文持久化）
- D5：新阶段管线为 think → plan → design → build → review → ship → reflect（7 阶段）。build 合并前后端（支持并行），review 融合代码审查+测试+安全，ship 覆盖部署+监控，reflect 覆盖回顾+学习+运营
- D6：质量门禁采用分级机制。P0（必须通过）：安全漏洞、编译错误、类型错误——硬阻断；P1（建议通过）：代码风格、测试覆盖率、lint 警告——软警告可跳过
- D7：持续学习采用分层写入（由 D21 修订）。编排器 skill 写自然语言摘要、PreCompact hook 写上下文快照、SessionEnd hook 只写轻量元数据。Hook 禁止调 LLM（D21）
- D8：迁移策略为新建重写。保留旧 dev-* skills 不动，新建一套同名前缀新阶段名的 skills
- D9：新 skills 命名为 dev-think、dev-plan、dev-design、dev-build、dev-review、dev-ship、dev-reflect，编排器仍叫 dev-workflow
- D10：项目结构为 skills/（7 阶段）+ hooks/（Hook 脚本）+ orchestrator/（编排器）+ scripts/（共享工具）；运行时写入目标项目 docs/workflow/，含 state.yml、阶段产出、warnings/（P1 警告）、reports/（机器产物）、learnings/、archive/
- D11：Hook 实现语言为 Node.js。理由：Claude Code 用户必然有 Node 环境，Bash 在 Windows 不可靠
- D12：质量门禁在阶段转换时执行（非每次 Stop）。各阶段 P0/P1 门禁：think（产出存在性→竞品深度）、plan（PRD 含验收标准→故事覆盖）、design（API/模型完整→schema 校验）、build（编译+类型通过→lint+覆盖率+残留）、review（安全漏洞+P0 bug→风格+重复+测试率）、ship（部署成功+健康检查→性能+监控）、reflect（learnings 已写入→回顾+指标）
- D13：Hook 职责分配（10 handler / 8 类事件）——SessionStart（上下文恢复+环境检测）、PreToolUse[Bash]（危险命令拦截，使用 permissionDecision 结构化输出）、PreToolUse[Edit|Write|MultiEdit]（敏感文件保护）、PostToolUse[Edit|Write|MultiEdit]（残留检测 P1）、PostToolUse[Bash]+PostToolUseFailure[Bash]（命令结果验证，同脚本双注册）、Stop（批量格式化+lint+P1 警告收集）、PostToolBatch（批量操作后汇总验证）、PreCompact（上下文持久化）、SessionEnd（轻量级学习元数据，需配置 timeout: 10000）
- D14：阶段转换采用混合机制。Agent 完成当前阶段后主动建议转换，用户确认后编排器执行 P0 门禁检查，通过则转换到下一阶段
- D15：dev-build 按项目类型分支。先检测技术栈，纯前端只跑前端、纯后端只跑后端、全栈两者并行构建
- D16：reflect 阶段双重模式——管线内 reflect 后可循环回 build（迭代模式），也可脱离管线独立运行（直接触发回顾）
- D17：跨会话恢复采用最小恢复。SessionStart 读取 state.yml（当前阶段、项目类型、关键决策）+ 当前阶段 learnings/<stage>.md 自然语言摘要；阶段产出文件由 AI 按需自行读取，不预加载全部上下文
- D18：阶段失败处理为 P0 暂停等人工 + P1 记录警告并继续。不做自动重试，避免掩盖错误
- D19：安装方式为 NPX 一键安装（npx dev-workflow init）。Hooks 脚本复制到目标项目 .claude/hooks/dev-workflow/（非 npm 缓存，非全局），settings.json 使用项目相对路径引用。npx dev-workflow upgrade 覆盖更新，VERSION 文件记录版本
- D20：分发形态为 npm 包（NPX），不支持 Claude Code plugin 格式。Plugin 格式后续按需添加
- D21：Hook 脚本禁止调用 LLM 或读取 transcript。超时不可控。学习提取仅由编排器 skill（会话内主动写入）完成；PreCompact 只做结构化状态快照（不提取、不生成摘要）；hook 只做轻量级文件 I/O
