# Review Desk · Antigravity 插件

[![Build and test](https://github.com/liu111111520/antigravity-review-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/liu111111520/antigravity-review-desk/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-0.8.3-blue)
![Node](https://img.shields.io/badge/node-%E2%89%A522-339933)
![License](https://img.shields.io/badge/license-MIT-informational)

[English](README.md) · [简体中文](README.zh-CN.md) · [核心亮点](#核心亮点) · [安装步骤](#安装) · [量化对比](#量化效果对比关闭复审-vs-gemini-4-carbon-high-vs-claude-opus-55-high) · [下载插件 ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**在 Antigravity 对话输入框底栏一键切换 Claude、Gemini 或外部 Codex GPT 担任独立审查员。** 无需更改主模型，也无需频繁打开设置页——三大系列各自独立记忆默认型号与思考强度：Claude / Gemini 通过 Antigravity 原生只读 **Swarm** 复审（支持 Claude 5h/周额度耗尽自动切 Gemini），外部 GPT 通过本地只读 **Codex CLI** 执行多轮闭环复审。

![Review Desk v0.8.3 交互演示：在底栏开启自动复审，切换 Claude、Gemini 与外部 GPT 品牌页签、调节 6.2 Astra XHigh 并填写审查重点](docs/media/review-desk-demo.gif)

## 核心亮点

- **底栏三品牌快速切换**：点开输入框底栏弹层，即可通过带独立品牌图标与高亮下划线的页签秒切 **Claude / Gemini / GPT**，下方联动呈现品牌染色模型胶囊，无需跳出对话。
- **独立预设自动记忆**：切换系列时自动恢复该系列上次使用的默认型号与思考强度（支持最高 `Ultra`）。
- **双 Harness 只读隔离**：Claude / Gemini 走 Antigravity 原生只读 Swarm 审查；GPT 走本地只读 `codex exec -s read-only` 外部 CLI，禁止 Swarm 冒充 GPT 模型。
- **Claude 额度耗尽自动降级**：检测到 Claude 5h 或每周额度耗尽（`0%` / `429`）时自动切换至你预设的 Gemini 审查方案，并在界面高亮提示降级来源。
- **全模型列表自动同步**：通过 `agy models` 与 `codex debug models`（及 `~/.codex/models_cache*.json` 兜底）实时并发刷新，自动跟踪官方新发布的 Claude / Gemini 与最新一代 GPT 模型。
- **自动协商轮数 & 常用重点胶囊**：默认支持主模型主导的 **自动协商**（也可设为 `1–8` 轮上限），并将简短审查重点自动沉淀为可点击复用标签。
- **中英文双语界面**：全新安装默认英文，可在设置内一键切换为 **简体中文**，底栏胶囊、弹层与侧栏全量同步。

## 审查引擎与模型支持

| 审查系列 | 品牌图标与主题色 | 执行后端 | 模型自动同步来源 | 支持思考强度 |
| --- | --- | --- | --- | --- |
| **Claude** | 陶土橙放射星芒 | Antigravity 原生只读 Swarm | `agy models`（自动过滤 Orchestrator） | `低` · `中` · `高` |
| **Gemini** | 天蓝色四角星标 | Antigravity 原生只读 Swarm | `agy models`（自动过滤 Orchestrator） | `低` · `中` · `高` · `超高` |
| **GPT (Codex)** | 翡翠绿六瓣花结 | 外部只读 `codex` CLI | `codex debug models` / `~/.codex/models_cache*.json`（自动锁定最新可见 GPT 代次） | `低` · `中` · `高` · `超高` · `最高` · `极致` |

## 界面预览

**深色主题（English）—— 外部 Codex `GPT-6.2-Astra`（`XHigh · Max`），显示翡翠绿六瓣图标、`Codex CLI` 标识与同步的侧栏设置：**

![Review Desk v0.8.3 深色英文界面：底栏 GPT 复审胶囊、三品牌页签与 6.2 Astra 超高推演滑块及同步侧栏](docs/media/review-desk-en.png)

**浅色主题（简体中文）—— 原生 Swarm `Claude Opus 5.5`（`高`），显示陶土橙星芒图标、三品牌页签与常用中文重点胶囊：**

![Review Desk v0.8.3 浅色简体中文界面：底栏 Claude 复审、陶土橙图标、Opus 5.5 选型、重点复用胶囊与侧栏设置](docs/media/review-desk-zh.png)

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

1. **底栏快捷操控**：点击底栏入口开关 **自动复审**，在三品牌页签间直接切换 **Claude**、**Gemini** 与 **GPT**，点选模型胶囊、滑动思考强度（`低`–`极致`）并输入或点选常用审查重点。
2. **侧栏全局默认与降级配置**：在 **Review Desk → 设置** 可切换 **English / 简体中文**，分别预置三个系列的默认型号、开启 **Claude 额度耗尽自动切 Gemini**，并选择 **自动**（默认，主模型主导按需协商）或 **1–8 轮**。
3. **双 Harness 模型自动更新**：Antigravity 模型列表（`agy models`）与 Codex 最新可见代次 GPT（`codex debug models` / `~/.codex/models_cache*.json`）会在 Sidecar 启动、桌面重连、每 6 小时、设置页检测到过期或点击 **↻** 时自动刷新。
4. **对话内闭环复审**：审查建议与共识结论直接输出在当前对话；**Swarm → Members** 可核验 Claude / Gemini 实际执行模型，外部 Codex CLI 结果与 **单次审查** 均会标明外部来源。[Antigravity Swarm 文档](https://antigravity.google/docs/swarm)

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

这是 Review Desk 早期开发双语界面、Claude／Gemini 审查员切换和实时模型列表的真实 Antigravity 主对话原图。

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
