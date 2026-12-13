# Review Desk for Antigravity

[![Build and test](https://github.com/liu111111520/antigravity-review-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/liu111111520/antigravity-review-desk/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-0.8.3-blue)
![Node](https://img.shields.io/badge/node-%E2%89%A522-339933)
![License](https://img.shields.io/badge/license-MIT-informational)

[English](README.md) · [简体中文](README.zh-CN.md) · [Highlights](#highlights) · [Install](#install) · [Benchmark](#quantified-comparison-review-off-vs-gemini-vs-claude) · [Download ZIP](https://github.com/liu111111520/antigravity-review-desk/releases/latest/download/review-desk.zip)

**Peer review every Antigravity task with Claude, Gemini, or external Codex GPT — switched in one click right inside the composer.** Configure independent model and thinking-level presets for each harness without changing your primary agent. Internal Claude and Gemini reviews run in read-only **Antigravity Swarm** (with automatic Claude-to-Gemini quota fallback), while external GPT reviews run through your local read-only **Codex CLI**.

![Review Desk v0.8.3 demo: toggle Auto Review in the composer, switch across Claude, Gemini, and external GPT tabs with distinct brand icons, select 6.2 Astra XHigh, and set focus chips](docs/media/review-desk-demo.gif)

## Highlights

- **Composer-first 3-brand switcher**: Open the footer popover to switch between **Claude**, **Gemini**, and **GPT** tabs with distinct brand icons, signature colors, and brand-tinted model pills — no trip to Settings required.
- **Per-harness preset memory**: Switching providers automatically restores that provider's saved model and thinking tier (`Low` to `Ultra`).
- **Dual-harness read-only execution**: Claude & Gemini run inside Antigravity's read-only Swarm; GPT models execute externally via read-only `codex exec -s read-only`, blocking cross-model impersonation.
- **Claude quota fallback**: When Claude 5h or weekly quota hits `0%` / `429`, Review Desk automatically hands the review off to your preset Gemini model and shows a fallback pill in the UI.
- **Automatic live model updates**: Syncs Claude, Gemini (`agy models`), and the latest visible Codex GPT generation (`codex debug models` + `~/.codex/models_cache*.json`) on startup, reconnect, every 6 hours, or via **↻**.
- **Auto negotiation & focus chips**: Choose leader-guided **Auto** rounds (default) or **1–8 rounds**, plus reusable short focus chips saved automatically from past prompts.
- **Bilingual interface**: English by default, switchable to **简体中文** in Settings across both the composer widget and side pane.

## Supported Harnesses & Models

| Reviewer Brand | Icon & Accent | Execution Backend | Live Model Sync Source | Thinking Tiers |
| --- | --- | --- | --- | --- |
| **Claude** | Terracotta Sunburst | Read-only Antigravity Swarm | `agy models` (excludes Orchestrators) | `Low` · `Med` · `High` |
| **Gemini** | Sky-Blue Star | Read-only Antigravity Swarm | `agy models` (excludes Orchestrators) | `Low` · `Med` · `High` · `XHigh` |
| **GPT (Codex)** | Emerald Rosette | Read-only external `codex` CLI | `codex debug models` / `~/.codex/models_cache*.json` (latest visible GPT generation) | `Low` · `Med` · `High` · `XHigh` · `Max` · `Ultra` |

## Interface Showcase

**Dark theme (English) — External Codex `GPT-6.2-Astra` (`XHigh · Max`) with `Codex CLI` badge and synchronized sidebar settings:**

![Dark English Review Desk v0.8.3 interface showing the GPT Review composer capsule, 3-brand tab bar with GPT active, 6.2 Astra XHigh slider, focus chips, and synced sidebar settings](docs/media/review-desk-en.png)

**Light theme (简体中文) — Native Swarm `Claude Opus 5.5` (`高`) with terracotta branding and reusable Chinese focus chips:**

![Light Simplified Chinese Review Desk v0.8.3 interface showing Claude Review with terracotta sunburst icon, 3-brand tab bar, Opus 5.5 active, Chinese focus chips, and synced sidebar settings](docs/media/review-desk-zh.png)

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

1. **Quick switching in the composer**: Click the footer trigger to toggle **Auto Review**, switch tabs between **Claude**, **Gemini**, and **GPT**, pick a model pill, drag the thinking slider (`Low`–`Ultra`), and select or type focus phrases.
2. **Global preferences in the sidebar**: In **Review Desk → Settings**, pick **English** or **简体中文**, set fallback defaults for each harness, keep **Auto-fallback to Gemini** on, and choose **Auto** rounds (default, leader-guided negotiation) or **1–8 rounds**.
3. **Automatic live model updates**: Both Antigravity (**Claude / Gemini** from `agy models`) and **Codex** (latest visible GPT generation from `codex debug models` / `~/.codex/models_cache*.json`) refresh automatically—whenever new model releases ship, Review Desk updates the list automatically.
4. **Verify results in chat**: Review findings and consensus verdicts appear in your active chat. **Swarm → Members** verifies Claude/Gemini Swarm runs, while MCP tool output and **Single Review** confirm external Codex CLI provenance. [Antigravity Swarm documentation](https://antigravity.google/docs/swarm)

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
- **Speed & complementary depth**: **Claude Opus 5.5 (High)** matched Gemini's accuracy at **5.25x lower review latency** (`+41.0s` vs `+215.2s` per task), preserved legitimate `%` filenames (`100%.txt`), separated transient `408` from non-transient `501/505`, and caught `setTimeout(..., Infinity)` overflow & slot liveness in `job-queue-fix`. **Gemini 4 Carbon (High)** additionally flagged dummy-base `new URL(..., 'https://example.invalid')` protocol-relative bypasses (`//evil.com`), balanced-parenthesis link truncation in `safe-comment-html`, and V8 sloppy `Date.parse("invalid-1")` fallback — showing why pairing a fast primary model with switchable Claude/Gemini/GPT reviewers pays off.

## Real Antigravity review log

These are screenshots from the Antigravity task that built language switching, Claude and Gemini reviewer selection, and live model updates for Review Desk.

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
