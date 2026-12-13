# Review Desk — Antigravity plugin

[English](https://github.com/liu111111520/antigravity-review-desk#readme) · [简体中文](https://github.com/liu111111520/antigravity-review-desk/blob/main/README.zh-CN.md)

1. Extract this release so that `plugin.json` is at the root of the extracted directory.
2. Fully quit Antigravity. With Node.js 22+ and the official Antigravity CLI on PATH, run `node ./review-desk/install.mjs`. This installs Review Desk and enables its composer footer.
3. Start Antigravity using the desktop launch instructions in the linked guide. Open a task chat and check for the Review Desk controls next to the native review mode selector.
4. In Review Desk settings (or directly inside the composer footer popover), switch between **Claude**, **Gemini**, and external **Codex GPT** (latest generation only, synced automatically alongside `agy models`) with independent saved presets, keep **Auto-fallback to Gemini** on, and choose **Auto** rounds (default) or **1–8**. Use the footer switch to turn on **Auto Review** and send a task.

The Antigravity sidebar also provides settings and a single-review tab. See `dist/THIRD-PARTY-NOTICES.txt` for bundled dependency licenses.
