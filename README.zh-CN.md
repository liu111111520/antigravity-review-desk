# Review Desk · Antigravity 插件

[English](README.md) · [简体中文](README.zh-CN.md) · [安装步骤](#安装) · [下载插件 ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**Review Desk 是 Antigravity 的自动复审插件，支持 Antigravity 内置 Claude / Gemini 以及外部 Codex 最新 GPT 模型（如 GPT-6.2-Sol / GPT-6.2-Astra）担任独立审查员。** 三个系列各自持久化默认型号与思考强度：Claude / Gemini 通过 Antigravity 原生只读 Swarm 复审（支持 Claude 5h/周额度耗尽自动切 Gemini），Codex GPT 通过本地只读 `codex` CLI 作为外部 Harness 执行审查；且当 Antigravity 中的 Claude/Gemini 或 Codex 中的 GPT 模型后续更新发布时，模型列表都会自动同步跟进。

![Review Desk 操作动图：开启自动复审，在设置中从 Claude 切到 Gemini，然后选择 Gemini Hydrogen、调整思考强度并填写重点](docs/media/review-desk-demo.gif)

## 安装

### 1. 下载插件

准备好 [Antigravity 桌面版](https://antigravity.google/download)、[官方 CLI](https://antigravity.google/docs/getting-started/?tab=cli) 和 Node.js 22 或更新版本。先在终端确认 `node --version` 和 `agy --version` 可以运行，再下载预打包的 [review-desk.zip](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)。如需使用外部 GPT 模型担任审查员，请同时安装并登录 Codex CLI（或 Codex 桌面端）。

### 2. 解压并安装

完全退出 Antigravity，在 ZIP 所在文件夹打开终端，运行对应命令。安装程序会调用官方 `agy plugin install` 安装插件，并自动启用输入框底栏。

**Windows（PowerShell）**

```powershell
Expand-Archive .\review-desk.zip .\review-desk
node .\review-desk\install.mjs
```

**macOS / Linux**

```bash
unzip review-desk.zip -d review-desk
node ./review-desk/install.mjs
```

### 3. 启动 Antigravity 并确认底栏

输入框底栏依赖 Antigravity 的本机调试连接。如果你已有启用了该连接的启动方式，继续使用即可。否则，使用底栏时请用下面的命令从回环地址启动桌面应用。按实际安装位置调整程序路径。

**Windows（PowerShell）**

```powershell
& "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**macOS**

```bash
open -a Antigravity --args --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**Linux（在 Antigravity 桌面程序的解压目录中）**

```bash
./Antigravity --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

打开任务对话，在原生审查模式旁确认出现 **Claude 复审**、**Gemini 复审**或 **GPT 复审**。点击即可在底栏弹层内直接切换 **Claude / Gemini / GPT** 系列与具体模型、调整思考强度并填写审查重点，无需打开设置界面；侧栏用于全局默认项、协商轮数与单次审查。[Antigravity Sidecar 文档](https://antigravity.google/docs/sidecars)

## 使用

1. 在 **Review Desk → 设置** 选择 **简体中文**或 **English**，选择主审系列（**Claude**、**Gemini** 或 **Codex**），并分别为 **Claude 默认审阅**、**Gemini 默认审阅** 和 **Codex · GPT 默认审阅** 预设型号与思考强度（GPT 最新代次如 `6.2 Sol` / `6.2 Astra` 支持 `Low` 至 `Ultra`）。建议保持开启 **Claude 额度耗尽自动切 Gemini**，协商轮数可选 **自动**（默认，主模型主导按需协商）或 **1–8 轮**。
2. **双 Harness 模型自动更新**：Antigravity 模型列表（Claude / Gemini，源自 `agy models`）与 Codex 最新代次 GPT 模型列表（源自 `codex debug models` 与 `~/.codex/models_cache*.json`，自动过滤只保留最新可见 GPT 代次）会在 Sidecar 启动、桌面重连、每 6 小时、设置页打开检测到过期或点击 **↻** 时自动并发刷新——后续无论 Antigravity 更新 Claude/Gemini 还是 Codex 推出新一代 GPT，都会自动同步。
3. 开启 **自动复审**，按需填写审查重点，然后用原来的输入框发送任务。Claude / Gemini 通过原生 Swarm 复审；选择 Codex GPT 时通过本地只读 `codex exec` 外部 Harness 执行多轮闭环复审。
4. 在同一对话查看建议与最终结论。双方对最新版达成一致、达到轮数上限或需要你决定时，主模型会结束复审；**Swarm → Members** 可核对 Claude/Gemini 实际模型，Codex CLI 来源会在结果报告中标明。

桌面模式使用当前 Antigravity 登录账号的模型与额度。只想手动审一次时，在任务侧栏切换到 **单次审查**。[Antigravity Swarm 文档](https://antigravity.google/docs/swarm)

![简体中文设置和底栏：Claude 与 Gemini 可切换，当前选择 Claude Sonnet 并填写了审查重点](docs/media/review-desk-zh.png)

上方动图和界面截图使用发布版 Review Desk 控件，任务文字为演示数据。

## 量化效果对比：关闭复审 vs Gemini 4 Carbon (High) vs Claude Opus 5.5 (High)

基于完全相同基线的三组盲审配对实验：主模型统一使用 **Gemini 4 Hydrogen (Low)**（首轮生成平均 `14.0s`），在 **6 项工程与安全任务（共 36 条断言：12 条基础功能 + 24 条隐藏安全与边界不变量）** 上，对比直接交付（`关闭复审`）与在 Antigravity 原生 Swarm 中分别引入 **Gemini 4 Carbon (High)**、**Claude Opus 5.5 (High)** 执行最多 2 轮只读盲审（审查员均不可见隐藏测试与得分，主模型按建议修订并保留基础功能校验）。

![三组量化对比图：展示关闭复审、Gemini 4 Carbon High 与 Claude Opus 5.5 High 在零缺陷可交付率、逃逸缺陷削减、隐藏安全防护与耗时上的差异](docs/media/review-comparison.svg)

| 高含金量核心指标 | 关闭复审（Review Off） | Gemini 4 Carbon (High) | Claude Opus 5.5 (High) |
| --- | --- | --- | --- |
| **零缺陷可交付任务率（6/6 断言全过）** | 3 / 6 (50.0%) | **5 / 6 (83.3%) (+33.3 pt)** | **5 / 6 (83.3%) (+33.3 pt)** |
| **逃逸缺陷数（基线共 4 处漏网缺陷）** | 4 处逃逸 | **仅余 2 处 (-50%)** | **仅余 2 处 (-50%)** |
| **隐藏安全与边界通过率（24 项不变量）** | 20 / 24 (83.3%) | **22 / 24 (91.7%) (+8.3 pt)** | **22 / 24 (91.7%) (+8.3 pt)** |
| **总体断言通过率（36 条断言）** | 32 / 36 (88.9%) | **34 / 36 (94.4%) (+5.6 pt)** | **34 / 36 (94.4%) (+5.6 pt)** |
| **基础功能保持率（12 项主流程）** | 12 / 12 (100.0%) | **12 / 12 (100.0%) (0 回退)** | **12 / 12 (100.0%) (0 回退)** |
| 平均复审轮次（上限 2 轮） | — | 1.83 轮 | 1.83 轮 |
| 单任务平均额外耗时（审阅+修订） | — | +215.2s | **+41.0s（快 5.25 倍）** |

- **显著质量跃升（`50.0% → 83.3%` 零缺陷可交付率）**：两位审查员均成功挽回了 `tenant-path-guard` 的 `%2e%2e%2f` 编码目录穿越与空字节绕过（`5/6 → 6/6`）、补全了 `http-retry` 的 `Retry-After` 解析与 `AbortSignal` 竞态中断（`5/6 → 6/6`），并为 `config-store` 补齐了原型污染与 `Object.freeze` 不可变防护（维持 `4/6` 源于测试期望冻结属性写入静默失败与吞掉订阅异常，而双审查员采取了更严格的 `TypeError` / `AggregateError` 防线）。
- **效率对比与能力互补**：**Claude Opus 5.5 (High)** 在同等拦截率下额外耗时仅为 **`+41.0s`/任务（比 Gemini 组快 5.25 倍）**，精准保留含 `%` 合法文件名（如 `100%.txt`）、区分 `408` 与非瞬态 `501/505`、并捕获了 `job-queue-fix` 中 `setTimeout(..., Infinity)` 溢出与槽位活性隐患；**Gemini 4 Carbon (High)** 则额外抓出 `safe-comment-html` 的 `//evil.com` 基准 URL 绕过与括号 URL 截断、以及 V8 `Date.parse("invalid-1")` 宽松解析绕过——两者能力高度互补，也直接印证了 Review Desk 支持自由切换与额度自动降级的实用价值。

## 真实 Antigravity 复审日志

这是 Review Desk 当时开发双语界面、Claude／Gemini 审查员切换和实时模型列表的真实 Antigravity 主对话原图。

1. Gemini 启动只读审查员 **Claude Sonnet 5.5 Medium**。
2. Claude 首轮给出通过结论，同时提出三项优化建议。
3. Gemini 采纳建议、验证改动，再把修订版交给同一位审查员复查。

![标注了启动只读审查员、收到首轮反馈，以及验证改动后送交第二轮复审的 Antigravity 主对话时间线](docs/media/antigravity-review-timeline.png)

**4. 第二轮确认通过。** 主对话记录了双方达成一致，以及本轮采纳的三项修改。

![Antigravity 主对话的后台自动复审报告，显示两轮复审、三项已采纳的修订，以及高亮的第二轮通过结论](docs/media/antigravity-review-result.png)

## 从源码构建

```sh
npm ci
npm test
npm run package
agy plugin validate --strict ./review-desk.zip
```

打包命令生成可安装的 ZIP 和 SHA-256 校验文件。GitHub 自动生成的 Source code 压缩包适合开发使用。[MIT 许可证](LICENSE)
