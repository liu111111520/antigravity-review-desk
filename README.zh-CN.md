# Review Desk · Antigravity 插件

[English](README.md) · [简体中文](README.zh-CN.md) · [安装步骤](#安装) · [下载插件 ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**Review Desk 是 Antigravity 的自动复审插件，Claude 和 Gemini 都可以担任审查员。** 两个系列都支持单独选择型号和思考强度。主模型完成任务后，通过 Antigravity 原生 Swarm 请独立的只读审查员检查结果，再核实建议、修改并交回同一审查员复查。

![Review Desk 操作动图：开启自动复审，在设置中从 Claude 切到 Gemini，然后选择 Gemini Hydrogen、调整思考强度并填写重点](docs/media/review-desk-demo.gif)

## 安装

### 1. 下载插件

准备好 [Antigravity 桌面版](https://antigravity.google/download)、[官方 CLI](https://antigravity.google/docs/getting-started/?tab=cli) 和 Node.js 22 或更新版本。先在终端确认 `node --version` 和 `agy --version` 可以运行，再下载预打包的 [review-desk.zip](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)。

### 2. 解压并安装

在 ZIP 所在文件夹打开终端，运行对应的命令。传给 `agy plugin install` 的目录应直接包含 `plugin.json`。

**Windows（PowerShell）**

```powershell
Expand-Archive .\review-desk.zip .\review-desk
agy plugin install .\review-desk
```

**macOS / Linux**

```bash
unzip review-desk.zip -d review-desk
agy plugin install ./review-desk
```

### 3. 打开 Review Desk

完全退出并重新打开 Antigravity。在 **插件 → 已安装** 确认 **Review Desk** 已启用。点击左侧栏的 Review Desk 打开全局设置，或从 **任务侧栏 → + → 插件 → Review Desk** 发起单次审查。

<details>
<summary>可选：把 Review Desk 控件显示在输入框底栏</summary>

在同一文件夹运行对应命令，然后重启 Antigravity。

| Windows（PowerShell） | macOS / Linux |
| --- | --- |
| `node .\review-desk\enable-footer.mjs` | `node ./review-desk/enable-footer.mjs` |

底栏和 [agy-capsule](https://github.com/Lumidarin/agy-capsule) 一样使用 Antigravity 的本机调试连接。若启用 Sidecar 后仍看不到控件，完全退出 Antigravity，再通过下方命令以回环地址启动。按实际安装位置调整程序路径。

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

如果 Antigravity 更新影响底栏显示，仍可通过原生插件面板设置自动复审，已启用的 Hook 通过 Antigravity 运行。[Antigravity 插件文档](https://antigravity.google/docs/plugins) · [Sidecar 文档](https://antigravity.google/docs/sidecars)
</details>

## 使用

1. 在 **Review Desk → 设置** 选择 **简体中文**或 **English**，再选 Claude 或 Gemini 审查员、思考强度、以及 **1–8 轮**的上限。具体模型取决于你的 Antigravity 账号，可点 **↻** 通过 `agy models` 同步。
2. 开启 **自动复审**，按需填写审查重点，然后用原来的输入框发送任务。开关开启期间，符合条件的新任务会自动参与。
3. 在同一对话查看建议与最终结论。双方对最新版达成一致、达到轮数上限或需要你决定时，主模型会结束复审。**Swarm → Members** 可核对实际模型，**Board** 可查每轮消息。

桌面模式使用当前 Antigravity 登录账号的模型与额度。只想手动审一次时，在任务侧栏切换到 **单次审查**。[Antigravity Swarm 文档](https://antigravity.google/docs/swarm)

![简体中文设置和底栏：Claude 与 Gemini 可切换，当前选择 Claude Sonnet 并填写了审查重点](docs/media/review-desk-zh.png)

上方动图和界面截图使用发布版 Review Desk 控件，任务文字为演示数据。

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

打包命令生成可安装的 ZIP 和 SHA-256 校验文件。GitHub 自动生成的 Source code 压缩包适合开发使用。[MIT 许可证](LICENSE) · [Codex 交接日志](CODEX-LOG.md) · [Antigravity 交接日志](ANTIGRAVITY-LOG.md)
