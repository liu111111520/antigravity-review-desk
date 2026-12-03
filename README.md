# Review Desk for Antigravity

[English](README.md) · [简体中文](README.zh-CN.md) · [Download the Antigravity plugin](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**Review Desk is a Google Antigravity plugin for automatic peer review with Claude or Gemini.** The primary agent completes and validates your task. A separate, read-only reviewer checks the result through native Antigravity Swarm. The primary agent addresses verified findings and sends the revision back for review.

![Animated demo of the real Review Desk controls: enable review, open the footer, choose a Claude model, adjust thinking, and enter a focus](docs/media/review-desk-demo.gif)

## Install

Requirements: Google Antigravity **App**, the official Antigravity CLI (`agy`), and Node.js **22 or newer** on your PATH. Download **review-desk.zip** from [Releases](https://github.com/liu111111520/antigravity-review-desk/releases/latest).

| Windows (PowerShell) | macOS / Linux |
| --- | --- |
| `Expand-Archive .\review-desk.zip .\review-desk` | `unzip review-desk.zip -d review-desk` |
| `agy plugin install .\review-desk` | `agy plugin install ./review-desk` |
| `node .\review-desk\enable-footer.mjs` | `node ./review-desk/enable-footer.mjs` |

Fully quit and reopen Antigravity. In **Plugins → Installed**, confirm that **Review Desk** is enabled. Open it from the sidebar for global settings or from **Chat side panel → + → Plugins → Review Desk** for settings and one-off reviews.

<details>
<summary>Enable the composer footer on a fresh desktop install</summary>

The footer uses Antigravity’s local desktop debugging connection, like [agy-capsule](https://github.com/Lumidarin/agy-capsule). The setup script enables the Review Desk sidecar. If the footer is missing, fully quit the app and launch it with these loopback-only flags. Adjust the executable path for your installation.

**Windows (PowerShell)**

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

The settings panel and automatic review hook also work through Antigravity’s plugin interfaces when the footer is unavailable. Desktop layout changes can affect the footer. [Antigravity plugin documentation](https://antigravity.google/docs/plugins) · [Sidecar documentation](https://antigravity.google/docs/sidecars)
</details>

## Use it

1. In **Review Desk → Settings**, select **English** or **简体中文**, then choose a Claude or Gemini reviewer, its thinking level, and a limit of **1–8 rounds**. Model availability depends on your Antigravity account. Use **↻** to resync from `agy models`.
2. Turn on **Auto Review**, optionally enter a review focus, and send your task using the normal Antigravity composer. While the switch is on, eligible new turns participate automatically.
3. Read the findings and final verdict in the original chat. The run ends when both agents agree on the latest revision, hit the configured limit, or need your decision. **Swarm → Members** confirms the actual reviewer model and **Board** shows the review trail.

Desktop reviews use the models available under your current Antigravity sign-in. Choose **Single Review** in a chat's side pane when you want a one-off check. [Antigravity Swarm documentation](https://antigravity.google/docs/swarm)

![English Review Desk footer in dark mode, with Claude Opus, high thinking, and a short review focus](docs/media/review-desk-en.png)

The images render the shipped footer widget in a sample composer with synthetic text.

## Build from source

```sh
npm ci
npm test
npm run package
agy plugin validate --strict ./review-desk.zip
```

The package command creates the installable ZIP and its SHA-256 checksum. The source archive GitHub generates automatically is for development. See the [MIT license](LICENSE) and the [Codex](CODEX-LOG.md) and [Antigravity](ANTIGRAVITY-LOG.md) handoff notes.
