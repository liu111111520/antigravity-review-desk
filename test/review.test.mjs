import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { parseAgyResult } from "../src/agy.mjs";
import { updateSettings } from "../src/footer/state.mjs";
import { buildDispatchMessage, reviewModel } from "../src/review.mjs";
import { createReviewHandler, createSettingsHandler } from "../src/server.mjs";

const request = { request_id: "review-run-1", model: "opus", effort: "high" };
const report = {
  verdict: "CHANGES_REQUESTED",
  summary: "有一条失败路径未覆盖。",
  findings: [{
    severity: "blocking", location: "src/date.ts:42",
    issue: "漏测空输入。", recommendation: "添加空输入的用例。",
  }],
};

test("the panel routes either backend to the selected Claude or Gemini model", () => {
  const input = { requestId: request.request_id, model: "opus", effort: "high", focus: "边界条件" };
  const desktop = buildDispatchMessage({ ...input, route: "app" });
  const cli = buildDispatchMessage({ ...input, route: "cli" });
  for (const message of [desktop, cli]) {
    assert.match(message, /claude-opus-5-5-high/);
    assert.match(message, /effort="high"/);
    assert.doesNotMatch(message, /scope=/);
    assert.match(message, /实施方案和已有的相关改动/);
    assert.match(message, /主模型核实并落实/);
    assert.match(message, /review-run-1/);
    assert.match(message, /本对话总结/);
    assert.match(message, /边界条件/);
  }
  assert.match(desktop, /report_app_review/);
  assert.match(desktop, /post_message.+@coordinator/);
  assert.match(cli, /run_cli_review/);

  const geminiDesktop = buildDispatchMessage({
    requestId: "gem-req-1",
    model: "gemini-4-neon",
    effort: "xhigh",
    route: "app",
  });
  assert.match(geminiDesktop, /gemini-4-neon-xhigh/);
  assert.match(geminiDesktop, /Gemini/);
});

test("reviewModel rejects Orchestrator models and mismatched desktop reports", async (t) => {
  assert.throws(() => reviewModel("gemini-pro-orchestrator-neon", "medium"), /Orchestrator/);

  const dir = await mkdtemp(join(tmpdir(), "rd-srv-app-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");
  const handle = createReviewHandler(undefined, statePath);
  const input = { ...request, action: "report_app_review", source: "@verifier · Board #3", report };
  const selected = reviewModel("opus", "high");
  for (const observed_model of ["gemini-4-neon-medium", "claude-opus-5-5-medium", "Claude"]) {
    const response = await handle({ ...input, observed_model });
    assert.equal(response.isError, true);
    assert.equal(response.structuredContent.state, "error");
  }
  const response = await handle({ ...input, observed_model: selected.id });
  assert.deepEqual(response.structuredContent.report, report);
  assert.equal(response.structuredContent.effort, "high");
  assert.match(response.content[0].text, /需要修改/);
  assert.match(response.content[0].text, /添加空输入的用例/);

  // Gemini reviewer succeeds when Gemini was selected, and rejects Claude impersonation
  const geminiWrong = await handle({
    request_id: "gem-run-1",
    action: "report_app_review",
    model: "gemini-4-neon",
    effort: "xhigh",
    observed_model: "claude-opus-5-5-high",
    source: "@verifier",
    report,
  });
  assert.equal(geminiWrong.isError, true);

  const geminiOk = await handle({
    request_id: "gem-run-2",
    action: "report_app_review",
    model: "gemini-4-neon",
    effort: "xhigh",
    observed_model: "gemini-4-neon-xhigh",
    source: "@verifier",
    report,
  });
  assert.equal(geminiOk.isError, undefined);
  assert.equal(geminiOk.structuredContent.model, "gemini-4-neon");
  assert.equal(geminiOk.structuredContent.effort, "xhigh");

  const conflictingReport = await handle({
    ...input, observed_model: "Claude Opus 5.5 (High)", report: { ...report, verdict: "APPROVE" },
  });
  assert.equal(conflictingReport.isError, true);
  const malformedReport = await handle({ ...input, observed_model: selected.id, report: "{" });
  assert.equal(malformedReport.isError, true);
  assert.match(malformedReport.content[0].text, /JSON/);
  const legacy = await handle({ ...input, scope: "plan", effort: undefined, observed_model: reviewModel("opus").id });
  assert.equal(legacy.structuredContent.effort, "medium");
});

test("settings handler supports refresh_models while preserving preferences", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-srv-set-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");

  const handler = createSettingsHandler(statePath, async () => ({
    claude: [{
      key: "claude-sonnet-6-0",
      label: "Sonnet 6.0",
      fullLabel: "Claude Sonnet 6.0",
      efforts: [{ key: "medium", id: "claude-sonnet-6-0-medium" }],
    }],
    gemini: [{
      key: "gemini-5-flash",
      label: "5 Flash",
      fullLabel: "Gemini 5 Flash",
      efforts: [{ key: "high", id: "gemini-5-flash-high" }],
    }],
    updatedAt: 123456,
  }), async () => ({
    claude: { fiveHour: { remainingPct: 45, resetAt: null }, weekly: { remainingPct: 80, resetAt: null } },
    gemini: { fiveHour: { remainingPct: 90, resetAt: null }, weekly: null },
    checkedAt: Date.now(),
  }));

  await handler({ action: "save", language: "zh-CN", provider: "gemini", maxRounds: 7 });
  const refreshed = await handler({ action: "refresh_models" });
  assert.equal(refreshed.structuredContent.refreshed, true);
  assert.equal(refreshed.structuredContent.settings.language, "zh-CN");
  assert.equal(refreshed.structuredContent.settings.provider, "gemini");
  assert.equal(refreshed.structuredContent.settings.model, "gemini-5-flash");
  assert.equal(refreshed.structuredContent.settings.maxRounds, 7);
  assert.equal(refreshed.structuredContent.settings.quota.claude.fiveHour.remainingPct, 45);
});

test("one panel request creates one CLI review even when the tool is called concurrently", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-srv-cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");
  let runs = 0;
  const handle = createReviewHandler(async (input) => {
    assert.equal(input.model, "opus");
    assert.equal(input.effort, "high");
    assert.equal(input.evidence, "review material");
    runs += 1;
    return report;
  }, statePath);
  const input = { ...request, action: "run_cli_review", evidence: "review material" };
  const outputs = await Promise.all([handle(input), handle(input)]);
  assert.equal(runs, 1);
  assert.ok(outputs.every((output) => output.structuredContent.state === "complete"));
  const conflict = await handle({ ...input, evidence: "other material" });
  assert.equal(conflict.isError, true);
  assert.equal((await handle({ ...input, effort: "low" })).isError, true);
});

test("CLI adapter rejects partial results and reports login failure without leaking diagnostics", () => {
  const result = (fields) => JSON.stringify({ event: "result", result: { status: "SUCCESS", ...fields } });
  assert.deepEqual(parseAgyResult({ code: 0, stdout: result({ structured_output: report }), stderr: "" }), report);
  assert.throws(() => parseAgyResult({
    code: 0,
    stdout: result({ structured_output: report, finished_reason: "print_timeout" }),
    stderr: "",
  }), /没有返回完整/);
  assert.throws(() => parseAgyResult({
    code: 1, stdout: "", stderr: "Authentication required. https://example.invalid/oauth-private",
  }), (error) => /同一个 Google AI Pro/.test(error.message) && !error.message.includes("oauth-private"));
});

test("the installable MCP bundle advertises bilingual panel, app-only settings tool, and returns reports", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-mcp-"));
  const statePath = join(dir, "state.json");
  const executable = fileURLToPath(new URL("../plugin/dist/server.mjs", import.meta.url));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [executable],
    env: { ...process.env, REVIEW_DESK_STATE_PATH: statePath },
    stderr: "pipe",
  });
  const client = new Client({ name: "review-desk-smoke-test", version: "0.6.0" });
  const diagnostics = [];
  transport.stderr?.on("data", (chunk) => diagnostics.push(String(chunk)));
  t.after(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true });
    assert.equal(diagnostics.join(""), "");
  });
  await client.connect(transport);

  const { tools } = await client.listTools();
  assert.equal(tools.length, 2);
  const mainTool = tools.find((item) => item.name === "review_desk");
  const settingsTool = tools.find((item) => item.name === "review_desk_settings");
  assert.ok(mainTool);
  assert.ok(settingsTool);
  assert.deepEqual(
    mainTool._meta["com.google.antigravity/ui"].entrypoints.map((e) => e.type),
    ["aux_pane", "global"],
  );
  assert.deepEqual(settingsTool._meta.ui.visibility, ["app"]);

  const uri = mainTool._meta.ui.resourceUri;
  const { contents } = await client.readResource({ uri });
  assert.equal(contents[0].mimeType, "text/html;profile=mcp-app");
  assert.match(contents[0].text, /Request Review/);
  assert.match(contents[0].text, /简体中文/);
  assert.match(contents[0].text, /Max Rounds/);
  assert.match(contents[0].text, /Auto/);
  assert.match(contents[0].text, /Claude Default/);
  assert.match(contents[0].text, /Gemini Default/);
  assert.match(contents[0].text, /Auto-fallback to Gemini/);
  assert.doesNotMatch(contents[0].text, /审查范围/);

  const initialSettings = await client.callTool({ name: "review_desk_settings", arguments: { action: "get" } });
  assert.equal(initialSettings.structuredContent.state, "settings");
  assert.equal(initialSettings.structuredContent.settings.language, "en");
  assert.equal(initialSettings.structuredContent.settings.maxRounds, "auto");
  assert.equal(initialSettings.structuredContent.settings.fallbackToGeminiOnQuota, true);

  const savedSettings = await client.callTool({
    name: "review_desk_settings",
    arguments: {
      action: "save",
      language: "zh-CN",
      provider: "gemini",
      model: "gemini-4-neon",
      effort: "xhigh",
      providerDefaults: {
        claude: { model: "claude-opus-5-5", effort: "high" },
      },
      fallbackToGeminiOnQuota: true,
      enabled: true,
      maxRounds: 6,
      focusHistory: ["边界条件", "性能"],
    },
  });
  assert.equal(savedSettings.structuredContent.settings.language, "zh-CN");
  assert.equal(savedSettings.structuredContent.settings.provider, "gemini");
  assert.equal(savedSettings.structuredContent.settings.model, "gemini-4-neon");
  assert.equal(savedSettings.structuredContent.settings.effort, "xhigh");
  assert.equal(savedSettings.structuredContent.settings.providerDefaults.claude.model, "claude-opus-5-5");
  assert.equal(savedSettings.structuredContent.settings.enabled, true);
  assert.equal(savedSettings.structuredContent.settings.maxRounds, 6);
  assert.deepEqual(savedSettings.structuredContent.settings.focusHistory, ["边界条件", "性能"]);

  const switchedToClaude = await client.callTool({
    name: "review_desk_settings",
    arguments: { action: "save", provider: "claude" },
  });
  assert.equal(switchedToClaude.structuredContent.settings.model, "claude-opus-5-5");
  assert.equal(switchedToClaude.structuredContent.settings.effort, "high");
  assert.equal(switchedToClaude.structuredContent.settings.providerDefaults.gemini.model, "gemini-4-neon");

  const resetAuto = await client.callTool({
    name: "review_desk_settings",
    arguments: { action: "save", maxRounds: "auto" },
  });
  assert.equal(resetAuto.structuredContent.settings.maxRounds, "auto");

  const ready = await client.callTool({ name: "review_desk", arguments: {} });
  assert.equal(ready.structuredContent.state, "ready");
  const output = await client.callTool({
    name: "review_desk",
    arguments: { ...request, action: "report_app_review", observed_model: reviewModel("opus", "high").id, source: "@verifier · Board #3", report: JSON.stringify(report) },
  });
  assert.equal(output.structuredContent.report.verdict, "CHANGES_REQUESTED");
});

test("CLI and Swarm reviews auto-fallback to configured Gemini preset on Claude quota exhaustion", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-srv-fb-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");

  await updateSettings(statePath, {
    provider: "claude",
    providerDefaults: {
      claude: { model: "claude-opus-5-5", effort: "high" },
      gemini: { model: "gemini-4-carbon", effort: "high" },
    },
    fallbackToGeminiOnQuota: true,
  });

  const seenModels = [];
  const handle = createReviewHandler(async (input) => {
    seenModels.push(`${input.model}:${input.effort}`);
    if (String(input.model).startsWith("claude")) {
      throw Object.assign(new Error("Third-party quota reached"), { code: "QUOTA_EXHAUSTED" });
    }
    return report;
  }, statePath);

  const cliFallback = await handle({
    request_id: "cli-fb-run-1",
    action: "run_cli_review",
    model: "claude-opus-5-5",
    effort: "high",
    evidence: "diff here",
  });
  assert.equal(cliFallback.isError, undefined);
  assert.deepEqual(seenModels, ["claude-opus-5-5:high", "gemini-4-carbon:high"]);
  assert.equal(cliFallback.structuredContent.model, "gemini-4-carbon");
  assert.equal(cliFallback.structuredContent.effort, "high");
  assert.equal(cliFallback.structuredContent.fallbackFrom, "claude-opus-5-5-high");

  const rejectedNoReason = await handle({
    request_id: "app-fb-run-1",
    action: "report_app_review",
    model: "claude-opus-5-5",
    effort: "high",
    observed_model: "gemini-4-carbon-high",
    source: "@reviewer",
    report,
  });
  assert.equal(rejectedNoReason.isError, true);

  const acceptedFallback = await handle({
    request_id: "app-fb-run-2",
    action: "report_app_review",
    model: "claude-opus-5-5",
    effort: "high",
    observed_model: "gemini-4-carbon-high",
    fallback_reason: "claude_quota_exhausted",
    source: "@reviewer · Board #5",
    report,
  });
  assert.equal(acceptedFallback.isError, undefined);
  assert.equal(acceptedFallback.structuredContent.model, "gemini-4-carbon");
  assert.equal(acceptedFallback.structuredContent.fallbackFrom, "claude-opus-5-5-high");
  assert.match(acceptedFallback.content[0].text, /额度降级/);

  await updateSettings(statePath, { fallbackToGeminiOnQuota: false });
  const cliDisabled = await handle({
    request_id: "cli-fb-disabled",
    action: "run_cli_review",
    model: "claude-opus-5-5",
    effort: "high",
    evidence: "diff here",
  });
  assert.equal(cliDisabled.isError, true);

  const appDisabled = await handle({
    request_id: "app-fb-disabled",
    action: "report_app_review",
    model: "claude-opus-5-5",
    effort: "high",
    observed_model: "gemini-4-carbon-high",
    fallback_reason: "claude_quota_exhausted",
    source: "@reviewer · Board #6",
    report,
  });
  assert.equal(appDisabled.isError, true);
});
