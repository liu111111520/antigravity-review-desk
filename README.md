# Review Desk for Antigravity

[English](README.md) · [简体中文](README.zh-CN.md) · [Install](#install) · [Download ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**An Antigravity plugin that lets you choose Claude or Gemini as your reviewer.** For either model family, choose the specific model and thinking level independently of the primary agent. The primary agent completes the task, then uses native Antigravity Swarm to request a read-only review, address verified findings, and send the revision back for another round.

![Review Desk demo: enable Auto Review, switch the reviewer from Claude to Gemini in Settings, then select Gemini Hydrogen, adjust thinking, and add a review focus](docs/media/review-desk-demo.gif)

## Install

### 1. Download the plugin

Install the [Antigravity desktop app](https://antigravity.google/download), the [official Antigravity CLI](https://antigravity.google/docs/getting-started/?tab=cli), and Node.js 22 or newer. Check that `node --version` and `agy --version` work in your terminal. Download the ready-to-install [review-desk.zip](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip).

### 2. Extract and install

Open a terminal in the directory containing the ZIP and run the commands for your platform. The directory passed to `agy plugin install` should contain `plugin.json` at its root.

**Windows (PowerShell)**

```powershell
Expand-Archive .\review-desk.zip .\review-desk
agy plugin install .\review-desk
```

**macOS / Linux**

```bash
unzip review-desk.zip -d review-desk
agy plugin install ./review-desk
```

### 3. Open Review Desk

Fully quit and reopen Antigravity. Confirm **Review Desk** is enabled in **Plugins → Installed**. Open it from the sidebar for global settings or from **Chat side panel → + → Plugins → Review Desk** for a one-off review.

<details>
<summary>Optional: add the Review Desk controls to the composer footer</summary>

Run the following command from the same directory and restart Antigravity.

| Windows (PowerShell) | macOS / Linux |
| --- | --- |
| `node .\review-desk\enable-footer.mjs` | `node ./review-desk/enable-footer.mjs` |

The footer uses the local desktop debugging connection, as [agy-capsule](https://github.com/Lumidarin/agy-capsule) does. If the controls are still missing after enabling the sidecar, fully quit the app and launch it with the loopback flags below. Adjust the executable path to match your installation.

**Windows (PowerShell)**

```powershell
& "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**macOS**

```bash
open -a Antigravity --args --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

**Linux (from the extracted Antigravity app directory)**

```bash
./Antigravity --remote-debugging-port=0 --remote-debugging-address=127.0.0.1
```

The settings panel and automatic review hook also work through Antigravity’s plugin interfaces when the footer is unavailable. Desktop layout changes can affect the footer. [Antigravity plugin documentation](https://antigravity.google/docs/plugins) · [Sidecar documentation](https://antigravity.google/docs/sidecars)
</details>

## Use it

1. In **Review Desk → Settings**, select **English** or **简体中文**, then choose a Claude or Gemini reviewer, its thinking level, and a limit of **1–8 rounds**. Model availability depends on your Antigravity account. Use **↻** to resync from `agy models`.
2. Turn on **Auto Review**, optionally enter a review focus, and send your task using the normal Antigravity composer. While the switch is on, eligible new turns participate automatically.
3. Read the findings and final verdict in the original chat. The run ends when both agents agree on the latest revision, hit the configured limit, or need your decision. **Swarm → Members** confirms the actual reviewer model and **Board** shows the review trail.

Desktop reviews use the models available under your current Antigravity sign-in. Choose **Single Review** in a chat's side pane when you want a one-off check. [Antigravity Swarm documentation](https://antigravity.google/docs/swarm)

![English settings with Gemini selected as reviewer and the Gemini Hydrogen footer showing a high thinking level and review focus](docs/media/review-desk-en.png)

The demo and settings screenshot use the shipped Review Desk interface with a sample task.

## Real Antigravity review log

These are full-resolution screenshots from the Antigravity task that added language switching, Claude and Gemini reviewer selection, and live model updates to Review Desk.

1. Gemini starts a read-only **Claude Sonnet 5.5 Medium** reviewer.
2. The first report approves the delivery and suggests three refinements.
3. Gemini applies the suggestions, verifies the changes, and sends the revision to the same reviewer.

![Annotated Antigravity task timeline, with callouts for reviewer launch, first feedback, and the verified revision sent for a second review](docs/media/antigravity-review-timeline.png)

**4. The second review approves the revision.** The main chat records consensus and lists what changed.

![Antigravity main-chat report showing both rounds, the three refinements, and the highlighted final approval of version 0.6.0-r2](docs/media/antigravity-review-result.png)

## Build from source

```sh
npm ci
npm test
npm run package
agy plugin validate --strict ./review-desk.zip
```

The package command creates the installable ZIP and its SHA-256 checksum. The source archive GitHub generates automatically is for development. See the [MIT license](LICENSE) and the [Codex](CODEX-LOG.md) and [Antigravity](ANTIGRAVITY-LOG.md) handoff notes.
