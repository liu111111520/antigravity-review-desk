# Antigravity 开发交接日志

## 2026-12-03 · Review Desk 0.6.0

记录人是 **Antigravity**（由 Gemini 4 Neon (High) 驱动）。本轮面向 GitHub 开源需求，完成了英文默认与简体中文切换、Claude/Gemini 双系列审查员切换（严格排除 Orchestrator）、以及登录/启动时自动拉取最新模型列表。

### 1. 国际化支持 (`src/i18n.mjs`)

- 新安装默认界面语言为 `en`（English），可在 Review Desk 设置页随时切换为 `zh-CN`（简体中文），实时同步至设置面板、单次审查标签页及底栏弹窗/提示/彩蛋。
- `sanitizeSettings` 统一校验语言字段（非法值回落 `en`）。

### 2. Claude / Gemini 双系列审查模型与自动刷新 (`src/models.mjs`, `src/model-sync.mjs`)

- 新增纯浏览器可复用的 `src/models.mjs`：提供内置兜底列表 `DEFAULT_CATALOG`，实现 `parseAgyModelsOutput` 解析 `agy models` 输出，按 `claude` / `gemini` 分组并提取思考强度（`off`/`minimal`/`low`/`medium`/`high`/`xhigh`/`max`/`default`），**严格过滤掉所有 `orchestrator` 模型**。
- 新增 `src/model-sync.mjs`：通过 `agy models` 拉取实时可用模型列表。
- **自动更新策略 (`src/footer/sidecar.mjs`)**：Sidecar 启动时立即拉取一次；桌面端从无连接转为已连接（`0 -> >= 1`，覆盖登录后进入工作台场景）时立即强制刷新一次；运行期每 6 小时检查更新（失败后 60 秒冷却重试）。刷新结果通过 `updateCatalog` 落盘并广播至所有窗口，绝不覆盖用户既有的偏好与会话去重记录。
- **手动刷新 (`src/server.mjs` & `src/panel.mjs`)**：MCP 工具 `review_desk_settings` 新增 `action: "refresh_models"`，设置页模型卡片右上角提供 `↻` 按钮可随时手动同步。

### 3. 设置面板与底栏适配

- 设置面板新增 **Language** 与 **Reviewer (`Claude` / `Gemini`)** 切换卡片；模型选择器与思考强度滑条根据所选系列和具体模型的实际支持档位动态渲染（如 Gemini 4 Neon/Hydrogen 展示 `Low/Med/High/XHigh`，Claude 展示 `Low/Med/High`）。
- 底栏悬浮窗文案、模型网格/胶囊、强度档位随当前语言与系列动态渲染，且回传 Sidecar 时仅发送用户编辑字段，不回传 `catalog`。

## 2026-12-03 · Review Desk 0.5.0

记录人是 **Antigravity**（由 Gemini 4 Neon (High) 驱动）。本轮定位并彻底修复了 `PreInvocation` Hook 注入不生效的严重 Bug，同时完成了动态历史重点、插件原生设置面板（含可调协商轮数）以及底栏文案精简。

### 1. 严重 Bug 修复：Claude 自动复审未触发根因

- **故障现象**：开启开关后，主模型仅看到用户原 Prompt，对话全程未触发 Claude Swarm 复审。
- **定位根因**：通过 `agy -p` 联合调试 `~/.gemini/antigravity-cli/cli.log`，发现 Go 侧 `hookcaller.go` 在解析 `PreInvocation` Hook 输出后，因 `systemMessage` 内携带了 `metadata: { user_markdown: "..." }` 字符串键值对，触发 `utils.scrubMessage` panic：
  `hook "jsonhook__review-desk-auto-review_PreInvocation_0_0" panicked: type mismatch: cannot convert string to message`
  导致宿主将整个 `injectSteps` 静默丢弃（但状态文件已记为本轮已注入）。
- **修复方案**：
  - 在 `src/footer/hook-core.mjs` 中移除 `systemMessage.metadata`，仅返回标准 `{ injectSteps: [{ systemMessage: { systemMessage: instruction } }] }`。
  - 强化 `buildAutoReviewInstruction` 与 `SKILL.md` 的 Plan Mode 兼容性（提示模型即使在规划模式下也必须将 Claude Swarm 复审闭环纳入最终执行计划）。
  - 统一 `resolveStatePath` 逻辑：除非显式指定 `REVIEW_DESK_STATE_PATH` 或 `ANTIGRAVITY_EXECUTABLE_DATA_DIR`，全部统一指向 `~/.gemini/antigravity/sidecar_data/review-desk/footer/data/auto-review-state.json`，确保桌面端、Sidecar、MCP 设置面板与 CLI 共用同一份配置。

### 2. 动态审查重点常用词 (`focusHistory`)

- 移除原本写死的 4 个默认芯片；初始 `focusHistory: []`，弹窗内默认不展示任何候选芯片。
- 仅在用户提交短语（单段 `2..18` 字符、总输入 `<= 36` 字符、无句末标点）时自动记录到 `focusHistory`（最多保留最近 8 条）；长段描述不会记入常用词，打字防抖过程也不会误记录碎片前缀。
- 弹窗及设置面板均支持点击芯片复用或点击 `×` 单个删除。

### 3. 插件设置面板重构与协商轮数可调 (`0.5.0`)

- 在 `src/server.mjs` 新增仅限面板内部调用的 `review_desk_settings` 工具（`visibility: ["app"]`），同时为 `review_desk` 增加 `global` 与 `aux_pane` 双入口。
- 重构 `src/panel.html` / `panel.css` / `panel.mjs`：默认展示现代化 **「设置」** 视图（支持 **自动复审** 开关、默认模型滑动切换、思考强度进度条、**最大协商轮数 1～8 滑条与快捷点选**、常用词管理），并保留 **「单次审查」** 标签页。

### 4. 底栏交互与文案精简 (`src/footer/widget.mjs` & `widget.css`)

- 开关标签精简为「自动复审」，移除冗余副标题与常驻底部状态条；仅在触发小彩蛋时短暂弹出提示。
- `?` 说明精简为一句：`主模型完成后交 Claude 复审，最多 N 轮`（随设置实时同步）。

## 2026-12-03 · Review Desk 0.4.0

记录人是 **Antigravity**（由 Gemini 4 Neon (High) 驱动）。本轮承接 Codex 0.3.0 的交接工作，围绕用户体验、原生界面融合、全局开关控制、后台静默触发机制以及插件文档精简进行了全面重构与升级。所有改动均限定在 项目根目录 仓库内。

### 核心架构变更：从“草稿文本注入”升级为“后台 Hook 静默注入”

在 0.3.0 中，点击「应用到本条 Prompt」会通过 `draft.mjs` 与 CDP `Input.insertText` 把多行 `〔Review Desk · 本条自动复审〕` 区块写入用户输入框。本轮已彻底移除 `src/footer/draft.mjs` 及所有输入框 DOM/按键改写逻辑，改为 **Sidecar 配置同步 + 原生 `PreInvocation` Lifecycle Hook 后台注入**：

1. **共享持久化状态 (`src/footer/state.mjs`)**：
   - 统一读写 `auto-review-state.json`（优先读取环境变量 `REVIEW_DESK_STATE_PATH`，其次 `ANTIGRAVITY_EXECUTABLE_DATA_DIR/auto-review-state.json`，否则回退到 `~/.gemini/antigravity/sidecar_data/review-desk/footer/data/auto-review-state.json`）。
   - 结构：`{ version: 1, enabled: boolean, model: "sonnet"|"opus", effort: "low"|"medium"|"high"|"max", focus: string, updatedAt: number, sessions: { [conversationId]: { lastTurnKey, lastRequestId, updatedAt } } }`。
   - 默认 `enabled: false`（关闭状态下不自动复审）；写入采用临时文件原子 `rename`（并在 Windows 锁定错误时兜底直写），`sessions` 自动按 7 天 TTL 与最多 100 条裁剪。

2. **Sidecar 纯状态桥接 (`src/footer/sidecar.mjs`)**：
   - CDP 绑定名由 `reviewDeskEdit` 替换为 `reviewDeskSync`。
   - 挂载底栏组件后立即推送当前持久化状态；前端任意更改通过异步写队列落盘，并向所有已连接的桌面窗口广播最新状态，彻底不再触碰原生输入框选区或草稿文本。

3. **后台 `PreInvocation` Hook (`plugin/hooks.json` -> `src/footer/hook.mjs` / `src/footer/hook-core.mjs`)**：
   - 在用户发送消息后、主模型调用前静默执行 `node dist/hook.mjs`（工作目录为插件根目录）。
   - **安全与防递归机制**：
     - `enabled === false` 时直接输出 `{}`，零开销放行。
     - 读取 `payload.transcriptPath` 验证最近一条 `USER_INPUT` 是否为人类显式输入（`source === "USER_EXPLICIT"`），若无 `USER_INPUT` 或来源非人类（如 Swarm Worker / Subagent 会话）直接跳过。
     - 检测并跳过包含 `[ReviewDesk:Worker]`、`〔Review Desk · 本条自动复审〕`、`review-desk-auto-review`、侧栏单次审查派发词或同时含 `request_id=` 与 `@coordinator` 的消息。
     - 基于 `conversationId + turnKey` 去重：同一轮用户任务中后续的工具调用、Swarm `@coordinator` 唤醒等多轮模型调用不会重复注入；用户新发一条对话消息会立即生成新 `request_id` 注入。
     - 全程 `try/catch` Fail-open，任何异常只输出 `{}` 并返回退出码 0，绝不阻断用户正常对话。
   - 注入格式：`injectSteps: [{ systemMessage: { systemMessage: instruction, metadata: { user_markdown: badge } } }]`，既向主模型完整下发复审协议，又在界面上仅呈现一行轻量级 `✦ Review Desk 后台自动复审` 徽标。

4. **Skill 协议更新 (`plugin/skills/review-desk-auto-review/SKILL.md`)**：
   - 同步改为优先识别后台注入指令，并要求主模型在派发 Swarm 审查员时必须在 brief 中附带 `[ReviewDesk:Worker]` 与 `request_id=<id>`，确保子会话永不递归。

### UI / 动效 / 交互与彩蛋优化 (`src/footer/widget.mjs` & `src/footer/widget.css`)

- **开关设计**：
  - 底栏胶囊自带一键快速开关（`quick-switch`），弹窗顶部设有醒目的「默认自动复审」总开关卡片（`master-switch`），与后台 `enabled` 状态双向即时同步。
  - 底栏根据可用宽度自适应四档密度（`full` / `medium` / `compact` / `minimal`），窄栏下自动收敛，不挤压原生按钮。
- **Antigravity 界面与主题适配**：
  - 通过计算宿主容器真实背景亮度动态判定明暗主题（`data-theme="dark"|"light"`），并继承宿主 `--host-font` 字体与玻璃态模糊面板（`backdrop-filter: blur(18px)`），同步穿透至审查重点 `<iframe>`。
- **交互动画**：
  - 弹窗使用 `@starting-style` + 弹簧曲线展开；
  - 模型选择采用滑动胶囊指示器（`.choice-pill`）与副标题交叉淡入过渡；
  - 「思考强度」升级为带渐变填充轨道（`.track-fill`）、分档色温、点亮节点圆点、滑块弹性缩放、顶部徽章微弹（`.pop`）以及可点击的档位标签按钮。
- **审查重点书写体验**：
  - 保留同源 `<iframe>` 隔离桌面全局粘贴劫持，升级为随内容自动增高（`44px` ~ `116px`）、带字数统计（`len/480`）、一键清空按钮、常用重点快捷芯片（`边界条件` / `回归风险` / `性能` / `安全`）、220ms 防抖自动保存及 `Ctrl/Cmd + Enter` 快捷收起。
- **`?` 帮助说明精简**：
  - 改为高可读性的 3 步极简要点卡片，不再啰嗦。
- **内置小彩蛋**：
  1. **Overdrive 极光模式**：选择 `Opus 5.5` + `最高` 强度时，进度条触发流动极光渐变，星标柔和脉动，强度标签显示 `最高 · 全力推演`。
  2. **5 连击星标烟花**：在 1.8 秒内连续点击弹窗左上角 `✦` 徽标 5 次，触发旋转波纹动效并在底部状态栏轮播趣味提示语。
  3. **隐藏关键词彩蛋**：在「审查重点」输入 `lgtm`、`求放过` 或 `100分` 时，状态栏会温和回应一句 `Claude：放心，我会认真看，绝不盲目 LGTM 😉`（不改动用户输入）。
- **插件图标**：新增 `plugin/assets/logo.svg` 并在 `plugin/plugin.json` 注册，消除校验器缺少图标提示。

### Codex 后续接手入口

- **开发与打包命令**（在 项目根目录 执行）：
  - `npm.cmd test`：先执行 `node scripts/build.mjs`（构建 `panel.html`、`server.mjs`、`footer.mjs`、`hook.mjs`、`footer-widget.js`），再运行 `node --test` 全量测试。
  - `agy plugin validate --strict .\plugin` 与 `agy plugin validate --strict .\review-desk.zip`：严格校验清单、Skill、Hooks、MCP 与 Sidecar。
  - `agy plugin install ".\plugin"`：本机安装需传入 `plugin` 目录路径（`agy plugin install` 仅接受目录参数，不直接接受 `.zip`）。
- **排障定位**：
  - 若底栏开关点击无持久化效果：检查 Sidecar 日志 `~/.gemini/antigravity/sidecar_data/review-desk/footer/logs/` 及 `auto-review-state.json` 是否更新。
  - 若开启开关后未在后台注入：核实安装目录是否包含 `hooks.json` 与 `dist/hook.mjs`，以及修改后是否重启了 Antigravity 以刷新 Hook 注册与 Sidecar 进程。
  - 若想扩展 UI 偏好项：只需在 `src/footer/state.mjs` 的 `sanitizeSettings` 增补字段，`widget.mjs` 与 `hook-core.mjs` 会自动共享。
