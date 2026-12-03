# Review Desk · Antigravity 插件

[English](README.md) · [简体中文](README.zh-CN.md) · [下载 Antigravity 插件](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**Review Desk 是 Google Antigravity 的自动复审插件，支持 Claude 和 Gemini 审查员。** 主模型完成任务和验证后，通过 Antigravity 原生 Swarm 把结果交给独立的只读审查员，再核实并处理问题，将修订版送回同一审查员复查。

![Review Desk 操作动图：开启自动复审，打开底栏，选择 Claude 型号、调整思考强度并输入审查重点](docs/media/review-desk-demo.gif)

## 安装

需要 Google Antigravity **桌面版**、官方 CLI（`agy`）和 Node.js **22 或更新版本**，且命令已在 PATH 中。从 [Releases](https://github.com/liu111111520/antigravity-review-desk/releases/latest) 下载 **review-desk.zip**。

| Windows（PowerShell） | macOS / Linux |
| --- | --- |
| `Expand-Archive .\review-desk.zip .\review-desk` | `unzip review-desk.zip -d review-desk` |
| `agy plugin install .\review-desk` | `agy plugin install ./review-desk` |
| `node .\review-desk\enable-footer.mjs` | `node ./review-desk/enable-footer.mjs` |

完全退出并重新打开 Antigravity。在 **插件 → 已安装** 中确认 **Review Desk** 已启用。左侧栏可打开全局设置，任务对话也可通过 **侧栏 → + → 插件 → Review Desk** 打开设置或发起单次审查。

<details>
<summary>在新电脑上启用输入框底栏</summary>

底栏与 [agy-capsule](https://github.com/Lumidarin/agy-capsule) 一样使用 Antigravity 的本机调试连接。安装步骤中的脚本负责启用 Review Desk 的 Sidecar。如果底栏未出现，完全退出 Antigravity，通过下方命令以回环地址启动。按实际安装位置调整程序路径。

**Windows（PowerShell）**

```powershell
& "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**macOS**

```bash
open -a Antigravity --args --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**Linux**

```bash
antigravity --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

如果 Antigravity 更新影响底栏显示，仍可通过原生插件面板设置自动复审，已启用的 Hook 通过 Antigravity 运行。[Antigravity 插件文档](https://antigravity.google/docs/plugins) · [Sidecar 文档](https://antigravity.google/docs/sidecars)
</details>

## 使用

1. 在 **Review Desk → 设置** 选择 **简体中文**或 **English**，再选 Claude 或 Gemini 审查员、思考强度、以及 **1–8 轮**的上限。具体模型取决于你的 Antigravity 账号，可点 **↻** 通过 `agy models` 同步。
2. 开启 **自动复审**，按需填写审查重点，然后用原来的输入框发送任务。开关开启期间，符合条件的新任务会自动参与。
3. 在同一对话查看建议与最终结论。双方对最新版达成一致、达到轮数上限或需要你决定时，主模型会结束复审。**Swarm → Members** 可核对实际模型，**Board** 可查每轮消息。

桌面模式使用当前 Antigravity 登录账号的模型与额度。只想手动审一次时，在任务侧栏切换到 **单次审查**。[Antigravity Swarm 文档](https://antigravity.google/docs/swarm)

![简体中文浅色界面：自动复审开关、Claude 型号、思考强度和审查重点](docs/media/review-desk-zh.png)

图片在示例输入框中运行发布版底栏组件，任务文字为演示数据。

## 从源码构建

```sh
npm ci
npm test
npm run package
agy plugin validate --strict ./review-desk.zip
```

打包命令生成可安装的 ZIP 和 SHA-256 校验文件。GitHub 自动生成的 Source code 压缩包适合开发使用。[MIT 许可证](LICENSE) · [Codex 交接日志](CODEX-LOG.md) · [Antigravity 交接日志](ANTIGRAVITY-LOG.md)
