# Review Desk for Antigravity

[English](README.md) · [简体中文](README.zh-CN.md) · [Install](#install) · [Download ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**An Antigravity plugin that lets you choose Claude, Gemini, or external Codex GPT models as your reviewer.** Configure separate model and thinking-level presets for each harness independently of the primary agent. Internal Claude and Gemini reviews run in read-only native Antigravity Swarm (with optional automatic fallback from Claude to Gemini on 5h/weekly quota exhaustion), while external Codex reviews run through the local read-only `codex` CLI harness. Available models in both harnesses stay automatically up to date as new Claude, Gemini, and latest-generation GPT models ship.

![Review Desk demo: enable Auto Review, switch the reviewer from Claude to Gemini in Settings, then select Gemini Hydrogen, adjust thinking, and add a review focus](docs/media/review-desk-demo.gif)

## Install

### 1. Download the plugin

Install the [Antigravity desktop app](https://antigravity.google/download), the [official Antigravity CLI](https://antigravity.google/docs/getting-started/?tab=cli), and Node.js 22 or newer. Check that `node --version` and `agy --version` work in your terminal. Download the ready-to-install [review-desk.zip](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip). To use external GPT models as your reviewer, also install and sign in to the Codex CLI (or Codex desktop app).

### 2. Extract and install

Fully quit Antigravity. Open a terminal in the directory containing the ZIP and run the commands for your platform. The installer runs the official `agy plugin install` command and enables the Review Desk composer footer automatically.

**Windows (PowerShell)**

```powershell
Expand-Archive .\review-desk.zip .\review-desk
node .\review-desk\install.mjs
```

**macOS / Linux**

```bash
unzip review-desk.zip -d review-desk
node ./review-desk/install.mjs
```

### 3. Launch Antigravity with the composer footer

The composer footer uses Antigravity’s local debugging connection. If you already launch Antigravity with that connection enabled, continue using your existing launcher. Otherwise, start the desktop app using the loopback flags below each time you want the footer available. Adjust the executable path to match your installation.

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

Open a task chat and look for **Claude Review**, **Gemini Review**, or **GPT Review** beside the native review mode selector. Click it to open the composer popover—you can switch directly between **Claude**, **Gemini**, and **GPT** (as well as their models, thinking level, and review focus) without opening Settings. Use the sidebar for global defaults, round limits, and one-off reviews. [Antigravity Sidecars](https://antigravity.google/docs/sidecars)

## Use it

1. In **Review Desk → Settings**, select **English** or **简体中文**, choose the active reviewer harness (**Claude**, **Gemini**, or **Codex**), and preset separate default models and thinking levels across **Claude Default**, **Gemini Default**, and **Codex · GPT Default** (e.g., `GPT-6.2-Sol` and `GPT-6.2-Astra`, up to `Ultra` reasoning). Keep **Auto-fallback to Gemini** enabled so Claude 5h/weekly quota exhaustion (`0%` / `429`) seamlessly switches to your Gemini preset, and pick **Auto** (default, leader-guided negotiation) or **1–8 rounds**.
2. Both Antigravity (**Claude / Gemini** from `agy models`) and **Codex (latest GPT generation** from `codex debug models` / `~/.codex/models_cache*.json`) sync automatically on startup, desktop reconnect, every 6 hours, when stale settings open, or manually via **↻** — whenever Antigravity or Codex adds new model versions, Review Desk updates the list automatically.
3. Turn on **Auto Review**, optionally enter a review focus, and send your task using the normal Antigravity composer. While the switch is on, eligible new turns participate automatically (Claude/Gemini via Swarm; Codex GPT via read-only `codex exec`).
4. Read the findings and final verdict in the original chat. The run ends when both agents agree on the latest revision, hit the configured limit, or need your decision. **Swarm → Members** confirms Claude/Gemini reviewer models, and MCP tool output / **Single Review** confirms Codex CLI runs.

Desktop reviews use the models available under your current Antigravity sign-in. Choose **Single Review** in a chat's side pane when you want a one-off check. [Antigravity Swarm documentation](https://antigravity.google/docs/swarm)

![English settings with Gemini selected as reviewer and the Gemini Hydrogen footer showing a high thinking level and review focus](docs/media/review-desk-en.png)

The demo and settings screenshot use the shipped Review Desk interface with a sample task.

## Quantified comparison: Review Off vs Gemini vs Claude

Paired blind benchmark using **Gemini 4 Hydrogen (Low)** as the fast primary model (`14.0s` avg initial generation) across **6 realistic engineering and security tasks (36 assertions total: 12 happy-path + 24 hidden security/edge invariants)**. Both **Gemini 4 Carbon (High)** and **Claude Opus 5.5 (High)** performed up to 2 blind review rounds in Antigravity Swarm against the exact same saved baseline code without access to hidden tests, and the primary model applied verified fixes with a happy-path check.

![3-arm quantified benchmark comparing Review Off, Gemini 4 Carbon High, and Claude Opus 5.5 High across 6 engineering tasks and 36 assertions](docs/media/review-comparison.svg)

| Metric | Review Off | Gemini 4 Carbon (High) | Claude Opus 5.5 (High) |
| --- | --- | --- | --- |
| **Zero-defect deliverable rate (6/6 assertions)** | 3 / 6 (50.0%) | **5 / 6 (83.3%) (+33.3 pt)** | **5 / 6 (83.3%) (+33.3 pt)** |
| **Escaped baseline bugs remaining (of 4)** | 4 escaped | **2 (-50% escaped)** | **2 (-50% escaped)** |
| **Hidden security & edge invariants (24)** | 20 / 24 (83.3%) | **22 / 24 (91.7%) (+8.3 pt)** | **22 / 24 (91.7%) (+8.3 pt)** |
| **Overall assertions passed (36)** | 32 / 36 (88.9%) | **34 / 36 (94.4%) (+5.6 pt)** | **34 / 36 (94.4%) (+5.6 pt)** |
| **Happy-path retention (12 checks)** | 12 / 12 (100.0%) | **12 / 12 (100.0%) (0 regressions)** | **12 / 12 (100.0%) (0 regressions)** |
| Avg review rounds (max 2) | — | 1.83 | 1.83 |
| Avg extra time per task (review + fix) | — | +215.2s | **+41.0s (5.25x faster)** |

- **Shared defect rescue (`50.0% → 83.3%` zero-defect tasks)**: Both reviewers rescued URL-encoded path traversal (`%2e%2e%2f`) & NUL-byte bypasses in `tenant-path-guard` (`5/6 → 6/6`), added `Retry-After` + `AbortSignal` racing in `http-retry` (`5/6 → 6/6`), and enforced prototype-pollution & `Object.freeze` immutability guards in `config-store` (`4/6 → 4/6`, where the two remaining test checks expected silent failure on frozen writes and swallowed listener errors rather than strict `TypeError`/`AggregateError`).
- **Speed & complementary depth**: **Claude Opus 5.5 (High)** matched Gemini's accuracy at **5.25x lower review latency** (`+41.0s` vs `+215.2s` per task), preserved legitimate `%` filenames (`100%.txt`), separated transient `408` from non-transient `501/505`, and caught `setTimeout(..., Infinity)` overflow & slot liveness in `job-queue-fix`. **Gemini 4 Carbon (High)** additionally flagged dummy-base `new URL(..., 'https://example.invalid')` protocol-relative bypasses (`//evil.com`), balanced-parenthesis link truncation in `safe-comment-html`, and V8 sloppy `Date.parse("invalid-1")` fallback — showing why pairing a fast primary model with switchable Claude/Gemini reviewers pays off.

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

The package command creates the installable ZIP and its SHA-256 checksum. The source archive GitHub generates automatically is for development. See the [MIT license](LICENSE).
