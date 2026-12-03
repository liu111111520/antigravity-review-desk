# Codex 开发交接日志

## 2026-12-03 · Review Desk 0.6.1

记录人是 OpenAI Codex。本轮承接 Antigravity 的 0.6.0 开源准备，补齐发布、安装、国际化文档以及并发状态验证。

- 根目录有英文 README 与简体中文 README，互相提供语言入口。截图和动图使用发布版底栏组件与合成输入，没有使用个人账号或真实任务内容。
- 发布包包含预构建的 Hook、Sidecar、MCP 服务、界面、MIT 许可证和实际打包依赖的许可说明。解压后用 `agy plugin install` 安装。可选的 `enable-footer.mjs` 只启用本插件的 Sidecar 配置。
- Hook、设置面板与模型目录同步共同使用跨进程文件锁。状态通过原子替换写入，并发 Hook 对同一轮只注入一次。CI 在 Windows、macOS 和 Linux 构建、打包并从解压目录运行 Hook 与 MCP App。
- 发布命令为 `npm run package`，产物为 `review-desk.zip` 及 `review-desk.zip.sha256`。本机严格校验用 `agy plugin validate --strict ./review-desk.zip`。当前桌面布局和本机调试连接仍决定底栏是否显示。

## 2026-12-03 · Review Desk 0.3.0

记录人是 OpenAI Codex。本轮负责把 Antigravity 底栏的单次手动审查改为随任务 Prompt 发起的 Claude 自动复审，并更新底栏交互、发布包和使用说明。Antigravity 后续的独立开发日志由其维护。

### 实现

- `src/footer/widget.mjs` 和 `widget.css` 管理输入框底栏的紧凑弹窗、四档强度滑条、用途提示和应用／撤回操作。字体优先使用 Segoe UI 和 Microsoft YaHei UI，中文说明使用更高的前景对比。审查重点在同源的空白 iframe 中输入，避免桌面外层的全局粘贴快捷键改写原生草稿。
- `src/footer/auto-review.mjs` 生成随当前任务一起发送的可见设置区块，包含实际 Claude 模型 ID、用户填写的重点、请求 ID 和简化流程。`src/footer/draft.mjs` 在当前主输入框定位、插入或替换该段文字，保留正文和原生发送流程。
- `src/footer/sidecar.mjs` 负责连接已开启的本机 CDP，以隔离世界注入界面并处理插件自己生成的编辑请求。它只向当前输入框写入或撤回本次设置。关闭应用、切换对话或输入选区不再有效时，操作会放弃。实际任务由用户用原生按钮发送。
- `plugin/skills/review-desk-auto-review/SKILL.md` 记录主模型与 Swarm 审查员之间的协议。Gemini 先交付，Claude 针对指定版本回报，Gemini 核实并在授权内修改，再由同一成员复审。最多四轮。模型不符、权限或额度阻塞、无进展及超出授权时应报告未达成一致。
- 侧栏 MCP App 保留单次审查。底栏自动复审的协调和最终报告在 Antigravity 原生任务对话及 Swarm 看板内执行，属于模型按协议协作的流程。

### 接手入口

- 开发命令是 `npm.cmd test` 与 `agy plugin validate --strict .\plugin`。运行构建后将 `plugin/` 的内容放到 ZIP 根目录。
- 如果 Antigravity 更新后底栏消失，先检查 Review Desk Sidecar 是否启用、本机 `DevToolsActivePort` 是否存在及 Sidecar 自身日志。然后核对 `.agy-composer-footer`、`data-testid="agent-input-box"` 和主输入元素选择器。桌面界面接入依赖当前布局。
- 如果 Claude 审完但 Gemini 未继续，检查 Swarm 看板中的请求 ID、轮次、审查员实际模型和报告是否显式提及、唤醒 `@coordinator`。底栏组件的绿色只代表设置已加入草稿。

### 验证

- `npm.cmd test` 通过 7 项测试，覆盖原生审核提示词的顺序与停止条件、草稿区块的精确替换范围及原有 MCP 报告。目录与安装包均通过 `agy plugin validate --strict`。
- 本机 Antigravity 验证了滑条切换、问号提示、审查重点的独立粘贴、应用到原生草稿，以及更新和撤回。首次应用令原生发送保留任务和设置，撤回不发送新消息。
- 在底栏选择 Sonnet 5.5／低，向选着 Orchestrator（Neon）的新对话只发送一条只读测试 Prompt。主模型加载了插件技能。Swarm 看板第 2 条报告要求区分空字符串和整数 0，Gemini 修改方案后给同一成员复审，第 4 条报告通过修订后的版本。Members 页核实审查员为 `claude-sonnet-5-5-low`，任务对话回报一致。成员完成后进入待命。
- 实测组合为 Sonnet 5.5／低。Opus／最高已验证能写入草稿，未发起模型调用。轮次上限与停止条件由 Swarm 协作技能执行。
