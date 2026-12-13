import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  AUTO_ROUNDS,
  buildAutoReviewInstruction,
  defaultMaxRounds,
  normalizeMaxRounds,
  workerMarker,
} from "../src/footer/auto-review.mjs";
import { handlePreInvocation } from "../src/footer/hook-core.mjs";
import {
  extractShortFocusPhrases,
  mergeFocusHistory,
  readState,
  resolveStatePath,
  updateCatalog,
  updateQuota,
  updateSettings,
  writeState,
} from "../src/footer/state.mjs";
import { effortLabel, normalizeLanguage, t } from "../src/i18n.mjs";
import { isOrchestratorModel, parseAgyModelsOutput, parseCodexModelsOutput, resolveSelection } from "../src/models.mjs";
import { isClaudeQuotaExhausted, parseAgyUsageOutput } from "../src/quota.mjs";

const requestId = "c44b9104-4366-4ab9-8842-c569caa79abe";

const SAMPLE_AGY_MODELS = `Fetching available models...
gemini-4-neon-high\tGemini 4 Neon (High)
gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)
gemini-4-neon-medium\tGemini 4 Neon (Medium)
gemini-4-neon-low\tGemini 4 Neon (Low)
gemini-4-carbon-medium\tGemini 4 Carbon (Medium)
gemini-4-carbon-high\tGemini 4 Carbon (High)
gemini-4-carbon-low\tGemini 4 Carbon (Low)
gemini-pro-orchestrator-neon\tOrchestrator (Neon)
gemini-pro-orchestrator\tOrchestrator (Carbon)
gemini-pro-orchestrator-argon\tOrchestrator (Argon)
claude-opus-5-5-low\tClaude Opus 5.5 (Low)
claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)
claude-opus-5-5-high\tClaude Opus 5.5 (High)
claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)
claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)
claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)
`;

test("parseAgyModelsOutput parses Claude & Gemini models, sorts tiers, and excludes all Orchestrators", () => {
  const catalog = parseAgyModelsOutput(SAMPLE_AGY_MODELS);
  assert.ok(catalog);
  assert.deepEqual(catalog.claude.map((m) => m.key), ["claude-sonnet-5-5", "claude-opus-5-5"]);
  assert.deepEqual(catalog.gemini.map((m) => m.key), ["gemini-4-neon", "gemini-4-carbon"]);
  assert.equal(catalog.gemini.some((m) => isOrchestratorModel(m.key, m.fullLabel)), false);
  assert.equal(catalog.claude.some((m) => isOrchestratorModel(m.key, m.fullLabel)), false);

  const neon = catalog.gemini.find((m) => m.key === "gemini-4-neon");
  assert.deepEqual(neon.efforts.map((e) => e.key), ["low", "medium", "high", "xhigh"]);
  assert.equal(neon.label, "4 Neon");
  assert.equal(neon.fullLabel, "Gemini 4 Neon");
});

test("i18n defaults to English and supports Simplified Chinese switching", () => {
  assert.equal(normalizeLanguage(undefined), "en");
  assert.equal(normalizeLanguage("fr"), "en");
  assert.equal(normalizeLanguage("zh-CN"), "zh-CN");
  assert.equal(t("en", "autoReview"), "Auto Review");
  assert.equal(t("zh-CN", "autoReview"), "自动复审");
  assert.equal(t("en", "roundsAuto"), "Auto");
  assert.equal(t("zh-CN", "roundsAuto"), "自动");
  assert.equal(effortLabel("en", "xhigh"), "XHigh");
  assert.equal(effortLabel("zh-CN", "xhigh"), "超高");
});

test("background instruction supports Auto leader-authority negotiation, numeric limits, Claude/Gemini, and Plan Mode rule", () => {
  assert.equal(defaultMaxRounds, AUTO_ROUNDS);
  assert.equal(normalizeMaxRounds("auto"), "auto");
  assert.equal(normalizeMaxRounds(undefined), "auto");
  assert.equal(normalizeMaxRounds("bad"), "auto");
  assert.equal(normalizeMaxRounds(0), 1);
  assert.equal(normalizeMaxRounds(99), 8);

  const autoInstruction = buildAutoReviewInstruction({
    requestId,
    provider: "claude",
    model: "claude-opus-5-5",
    effort: "high",
    focus: "  检查并发竞争\n与空指针  ",
    maxRounds: "auto",
  });
  assert.match(autoInstruction, /claude-opus-5-5-high/);
  assert.ok(autoInstruction.includes(workerMarker));
  assert.ok(autoInstruction.includes(`request_id=${requestId}`));
  assert.match(autoInstruction, /轮数：自动协商/);
  assert.match(autoInstruction, /主模型（Leader）.*掌握最终决定权/);
  assert.match(autoInstruction, /Plan Mode/);
  assert.match(autoInstruction, /审查重点："检查并发竞争\\n与空指针"/);

  const geminiInstruction = buildAutoReviewInstruction({
    requestId,
    provider: "gemini",
    model: "gemini-4-neon",
    effort: "xhigh",
    maxRounds: 3,
  });
  assert.match(geminiInstruction, /gemini-4-neon-xhigh/);
  assert.match(geminiInstruction, /Gemini 4 Neon/);
  assert.match(geminiInstruction, /最多 3 轮/);
});

test("short focus phrase extraction saves concise terms and ignores long prose", () => {
  assert.deepEqual(extractShortFocusPhrases("边界条件、回归风险"), ["边界条件", "回归风险"]);
  assert.deepEqual(extractShortFocusPhrases("功能是否都正常实现"), ["功能是否都正常实现"]);
  assert.deepEqual(extractShortFocusPhrases("请全面检查整个系统架构重构方案中的所有边界情况、异步并发竞态条件以及兼容性"), []);
  assert.deepEqual(extractShortFocusPhrases("这里有一段很长的完整句子描述，不应该保存。"), []);

  let history = mergeFocusHistory([], "边界条件、并发安全");
  history = mergeFocusHistory(history, "并发安全、性能");
  assert.deepEqual(history, ["并发安全", "性能", "边界条件"]);

  for (let i = 1; i <= 10; i++) {
    history = mergeFocusHistory(history, `重点词${i}`);
  }
  assert.equal(history.length, 8);
  assert.equal(history[0], "重点词10");
});

test("state persistence defaults en/auto/disabled, migrates legacy keys, switches providers, and preserves sessions on catalog sync", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-state-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "auto-review-state.json");

  const initial = await readState(statePath);
  assert.equal(initial.language, "en");
  assert.equal(initial.provider, "claude");
  assert.equal(initial.enabled, false);
  assert.equal(initial.model, "claude-sonnet-5-5");
  assert.equal(initial.effort, "medium");
  assert.equal(initial.maxRounds, "auto");
  assert.deepEqual(initial.focusHistory, []);

  const now = Date.now();
  await writeState(statePath, {
    language: "zh-CN",
    enabled: false,
    model: "opus",
    effort: "high",
    focus: "边界",
    maxRounds: 6,
    sessions: {
      fresh: { lastTurnKey: "step:0", lastRequestId: "r1", updatedAt: now },
      stale: { lastTurnKey: "step:0", lastRequestId: "r0", updatedAt: now - 8 * 24 * 60 * 60 * 1000 },
    },
  });

  const draftOnly = await updateSettings(statePath, { enabled: true, focus: "边界条件" });
  assert.equal(draftOnly.language, "zh-CN");
  assert.equal(draftOnly.model, "claude-opus-5-5");
  assert.equal(draftOnly.maxRounds, 6);
  assert.deepEqual(draftOnly.focusHistory, []);

  const switched = await updateSettings(statePath, { provider: "gemini", effort: "xhigh" });
  assert.equal(switched.provider, "gemini");
  assert.equal(switched.model, "gemini-4-neon");
  assert.equal(switched.effort, "xhigh");

  const liveCatalog = parseAgyModelsOutput(SAMPLE_AGY_MODELS);
  const afterCatalog = await updateCatalog(statePath, liveCatalog);
  assert.equal(afterCatalog.provider, "gemini");
  assert.equal(afterCatalog.model, "gemini-4-neon");
  assert.equal(afterCatalog.language, "zh-CN");

  const saved = await updateSettings(statePath, { enabled: true, provider: "claude", model: "invalid", effort: "max", maxRounds: 99, focus: "  性能与安全  " }, { recordFocus: true });
  assert.equal(saved.enabled, true);
  assert.equal(saved.model, "claude-sonnet-5-5");
  assert.equal(saved.effort, "high");
  assert.equal(saved.maxRounds, 8);
  assert.equal(saved.focus, "性能与安全");
  assert.deepEqual(saved.focusHistory, ["性能与安全"]);

  const backToAuto = await updateSettings(statePath, { maxRounds: "auto" });
  assert.equal(backToAuto.maxRounds, "auto");

  const reloaded = await readState(statePath);
  assert.ok(reloaded.sessions.fresh);
  assert.equal(reloaded.sessions.stale, undefined);

  assert.equal(resolveSelection(liveCatalog, { provider: "gemini", model: "gemini-pro-orchestrator-neon" }).modelKey, "gemini-4-neon");
  assert.match(resolveStatePath({ env: {} }), /sidecar_data[\\/]review-desk[\\/]footer[\\/]data[\\/]auto-review-state\.json$/);
});

test("PreInvocation hook supports both Claude and Gemini, omits metadata, deduplicates, and prevents worker recursion", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-hook-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "auto-review-state.json");
  const transcriptPath = join(dir, "transcript.jsonl");

  await writeFile(
    transcriptPath,
    `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT" })}\n`,
    "utf8",
  );

  assert.deepEqual(await handlePreInvocation({
    conversationId: "conv-1",
    lastUserInput: "帮我优化按钮动画",
    transcriptPath,
    invocationNum: 0,
  }, { statePath }), {});

  await updateSettings(statePath, { enabled: true, provider: "gemini", model: "gemini-4-neon", effort: "xhigh", maxRounds: 6, focus: "兼容性" });
  const first = await handlePreInvocation({
    conversationId: "conv-1",
    lastUserInput: "帮我优化按钮动画",
    transcriptPath,
    invocationNum: 0,
  }, { statePath, uuid: () => "req-turn-1" });
  assert.equal(first.injectSteps?.length, 1);
  assert.equal(first.injectSteps[0].systemMessage.metadata, undefined);
  assert.match(first.injectSteps[0].systemMessage.systemMessage, /gemini-4-neon-xhigh/);
  assert.match(first.injectSteps[0].systemMessage.systemMessage, /request_id=req-turn-1/);
  assert.match(first.injectSteps[0].systemMessage.systemMessage, /最多 6 轮/);

  const afterFirst = await readState(statePath);
  assert.deepEqual(afterFirst.focusHistory, ["兼容性"]);

  assert.deepEqual(await handlePreInvocation({
    conversationId: "conv-1",
    lastUserInput: "帮我优化按钮动画",
    transcriptPath,
    invocationNum: 2,
  }, { statePath, uuid: () => "req-dup" }), {});

  await writeFile(
    transcriptPath,
    [
      JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT" }),
      JSON.stringify({ step_index: 4, source: "USER_EXPLICIT", type: "USER_INPUT" }),
    ].join("\n") + "\n",
    "utf8",
  );
  const secondTurn = await handlePreInvocation({
    conversationId: "conv-1",
    lastUserInput: "继续",
    transcriptPath,
    invocationNum: 0,
  }, { statePath, uuid: () => "req-turn-2" });
  assert.equal(secondTurn.injectSteps?.length, 1);
  assert.match(secondTurn.injectSteps[0].systemMessage.systemMessage, /request_id=req-turn-2/);

  const workerTranscript = join(dir, "worker.jsonl");
  await writeFile(workerTranscript, `${JSON.stringify({ step_index: 0, type: "PLANNER_RESPONSE" })}\n`, "utf8");
  assert.deepEqual(await handlePreInvocation({
    conversationId: "conv-worker",
    lastUserInput: "Review this patch",
    transcriptPath: workerTranscript,
    invocationNum: 0,
  }, { statePath }), {});

  assert.deepEqual(await handlePreInvocation({
    conversationId: "conv-marked",
    lastUserInput: `请只读审查 ${workerMarker} request_id=abc`,
    transcriptPath,
    invocationNum: 0,
  }, { statePath }), {});
});

function runHookCli(stdinText, statePath) {
  const hookBin = fileURLToPath(new URL("../plugin/dist/hook.mjs", import.meta.url));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [hookBin], {
      env: { ...process.env, REVIEW_DESK_STATE_PATH: statePath },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(stdinText);
  });
}

test("bundled hook.mjs outputs PreInvocation JSON without metadata via stdio and fails open on malformed input", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "auto-review-state.json");
  await updateSettings(statePath, { enabled: true, provider: "claude", model: "claude-sonnet-5-5", effort: "medium", focus: "单元测试" });

  const valid = await runHookCli(JSON.stringify({
    conversationId: "cli-conv",
    lastUserInput: "实现新功能",
    invocationNum: 0,
    initialNumSteps: 0,
    hookEventName: "PreInvocation",
  }), statePath);
  assert.equal(valid.code, 0);
  assert.equal(valid.stderr, "");
  const parsed = JSON.parse(valid.stdout);
  assert.equal(parsed.injectSteps?.length, 1);
  assert.equal(parsed.injectSteps[0].systemMessage.metadata, undefined);
  assert.match(parsed.injectSteps[0].systemMessage.systemMessage, /单元测试/);
  assert.match(parsed.injectSteps[0].systemMessage.systemMessage, /轮数：自动协商/);

  const malformed = await runHookCli("{not-json", statePath);
  assert.equal(malformed.code, 0);
  assert.equal(malformed.stdout, "{}");
});

test("concurrent hook processes inject once and preserve an overlapping settings update", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "review desk 区-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "settings.json");
  await updateSettings(statePath, { enabled: true, focus: "edge cases" });
  const hook = JSON.stringify({ conversationId: "parallel", lastUserInput: "Review this change", invocationNum: 0 });
  const [first, second] = await Promise.all([
    runHookCli(hook, statePath),
    runHookCli(hook, statePath),
    updateSettings(statePath, { maxRounds: 7 }),
  ]);
  assert.ok([first, second].every(({ code, stderr }) => code === 0 && stderr === ""));
  assert.equal([first, second].filter(({ stdout }) => JSON.parse(stdout).injectSteps).length, 1);
  const state = await readState(statePath);
  assert.equal(state.maxRounds, 7);
  assert.ok(state.sessions.parallel.lastRequestId);
});

test("parseAgyUsageOutput and isClaudeQuotaExhausted detect 5h, weekly, expired reset, and stale quota", () => {
  const now = Date.parse("2026-12-03T08:00:00Z");
  const future5h = "2026-12-03T13:00:00Z";
  const futureWeek = "2026-12-09T15:00:00Z";
  const sample = [
    `Gemini Models\tWeekly Limit Remaining\t75%\t${futureWeek}`,
    `Gemini Models\tFive Hour Limit Remaining\t72%\t${future5h}`,
    `Claude and GPT models\tWeekly Limit Remaining\t32%\t${futureWeek}`,
    `Claude and GPT models\tFive Hour Limit Remaining\t0%\t${future5h}`,
  ].join("\n");

  const parsed = parseAgyUsageOutput(sample, now);
  assert.ok(parsed);
  assert.equal(parsed.claude.fiveHour.remainingPct, 0);
  assert.equal(parsed.claude.weekly.remainingPct, 32);
  assert.equal(parsed.gemini.fiveHour.remainingPct, 72);

  assert.deepEqual(isClaudeQuotaExhausted(parsed, now), {
    exhausted: true,
    reason: "5h",
    resetAt: future5h,
  });

  const bothZero = {
    ...parsed,
    claude: {
      fiveHour: { remainingPct: 0, resetAt: future5h },
      weekly: { remainingPct: 0, resetAt: futureWeek },
    },
  };
  assert.deepEqual(isClaudeQuotaExhausted(bothZero, now), {
    exhausted: true,
    reason: "5h+weekly",
    resetAt: futureWeek,
  });

  assert.deepEqual(isClaudeQuotaExhausted(parsed, Date.parse("2026-12-03T13:05:00Z")), {
    exhausted: false,
    reason: null,
    resetAt: null,
  });

  assert.deepEqual(isClaudeQuotaExhausted(parsed, now + 7 * 60 * 60 * 1000), {
    exhausted: false,
    reason: null,
    resetAt: null,
  });
});

test("state persists independent Claude & Gemini presets and auto-falls back when Claude quota is 0%", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-quota-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");
  const transcriptPath = join(dir, "transcript.jsonl");
  await writeFile(transcriptPath, `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT" })}\n`);

  const afterPresets = await updateSettings(statePath, {
    enabled: true,
    provider: "claude",
    providerDefaults: {
      claude: { model: "claude-opus-5-5", effort: "high" },
      gemini: { model: "gemini-4-carbon", effort: "high" },
    },
    fallbackToGeminiOnQuota: true,
  });
  assert.equal(afterPresets.provider, "claude");
  assert.equal(afterPresets.model, "claude-opus-5-5");
  assert.equal(afterPresets.providerDefaults.gemini.model, "gemini-4-carbon");
  assert.equal(afterPresets.providerDefaults.gemini.effort, "high");

  const switchedGem = await updateSettings(statePath, { provider: "gemini" });
  assert.equal(switchedGem.model, "gemini-4-carbon");
  assert.equal(switchedGem.effort, "high");
  assert.equal(switchedGem.providerDefaults.claude.model, "claude-opus-5-5");

  await updateSettings(statePath, { provider: "claude" });
  const futureReset = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  await updateQuota(statePath, {
    claude: {
      fiveHour: { remainingPct: 0, resetAt: futureReset },
      weekly: { remainingPct: 40, resetAt: futureReset },
    },
    gemini: { fiveHour: { remainingPct: 80, resetAt: futureReset }, weekly: null },
    checkedAt: Date.now(),
  });

  const injectedFallback = await handlePreInvocation({
    conversationId: "conv-fallback",
    lastUserInput: "Check race conditions",
    transcriptPath,
    invocationNum: 0,
  }, { statePath, uuid: () => "req-fb-1" });
  const msg = injectedFallback.injectSteps[0].systemMessage.systemMessage;
  assert.match(msg, /gemini-4-carbon-high/);
  assert.match(msg, /额度自动降级/);

  await updateSettings(statePath, { fallbackToGeminiOnQuota: false });
  const noFallback = buildAutoReviewInstruction({
    requestId,
    provider: "claude",
    model: "claude-opus-5-5",
    effort: "high",
    providerDefaults: (await readState(statePath)).providerDefaults,
    fallbackToGeminiOnQuota: false,
    quota: (await readState(statePath)).quota,
  });
  assert.match(noFallback, /claude-opus-5-5-high/);
  assert.doesNotMatch(noFallback, /gemini-4-carbon-high/);
});

test("parseCodexModelsOutput selects latest visible GPT generation, auto-upgrades newer releases, and parseAgyModelsOutput picks up new Antigravity models", () => {
  const codexRaw = JSON.stringify({
    models: [
      { slug: "gpt-6.2-sol", display_name: "GPT-6.2-Sol", visibility: "list", priority: 1, supported_reasoning_levels: [{ effort: "low" }, { effort: "medium" }, { effort: "high" }, { effort: "xhigh" }, { effort: "max" }, { effort: "ultra" }] },
      { slug: "gpt-6.2-astra", display_name: "GPT-6.2-Astra", visibility: "list", priority: 2, supported_reasoning_levels: [{ effort: "low" }, { effort: "high" }, { effort: "ultra" }] },
      { slug: "gpt-6.1-terra", display_name: "GPT-6.1 Terra", visibility: "list", priority: 3, supported_reasoning_levels: [{ effort: "medium" }] },
      { slug: "gpt-6.3-hidden", display_name: "GPT-6.3-Hidden", visibility: "hide", priority: 0, supported_reasoning_levels: [{ effort: "high" }] },
      { slug: "gpt-reserve", display_name: "GPT-Reserve", visibility: "hide", priority: 4, supported_reasoning_levels: [{ effort: "high" }] },
      { slug: "codex-auto-review", display_name: "Codex Auto Review", visibility: "list", priority: 5, supported_reasoning_levels: [{ effort: "high" }] },
    ],
  });
  const parsed62 = parseCodexModelsOutput(codexRaw);
  assert.ok(parsed62);
  assert.deepEqual(parsed62.map((m) => m.key), ["gpt-6.2-sol", "gpt-6.2-astra"]);
  assert.deepEqual(parsed62[0].efforts.map((e) => e.key), ["low", "medium", "high", "xhigh", "max", "ultra"]);
  assert.equal(parsed62[0].label, "6.2 Sol");
  assert.equal(parsed62[1].label, "6.2 Astra");

  const upgraded = parseCodexModelsOutput(JSON.stringify({
    models: [
      { slug: "gpt-6.2-sol", display_name: "GPT-6.2-Sol", visibility: "list", priority: 1 },
      { slug: "gpt-6.3-nova", display_name: "GPT-6.3-Nova", visibility: "list", priority: 1, supported_reasoning_levels: [{ effort: "high" }, { effort: "ultra" }] },
    ],
  }));
  assert.deepEqual(upgraded.map((m) => m.key), ["gpt-6.3-nova"]);

  const agyUpgraded = parseAgyModelsOutput([
    "gemini-5-neon-ultra\tGemini 5 Neon (Ultra)",
    "claude-sonnet-6-0-ultra\tClaude Sonnet 6.0 (Ultra)",
    "gemini-pro-orchestrator-v5\tOrchestrator (V5)",
  ].join("\n"));
  assert.ok(agyUpgraded.gemini.some((m) => m.key === "gemini-5-neon" && m.efforts[0].key === "ultra"));
  assert.ok(agyUpgraded.claude.some((m) => m.key === "claude-sonnet-6-0" && m.efforts[0].key === "ultra"));
  assert.equal(agyUpgraded.gemini.some((m) => isOrchestratorModel(m.key, m.fullLabel)), false);
});

test("state and PreInvocation hook support 3 providers, partial catalog merges, and external Codex instructions", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-codex-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");
  const transcriptPath = join(dir, "transcript.jsonl");
  await writeFile(transcriptPath, `${JSON.stringify({ step_index: 0, source: "USER_EXPLICIT", type: "USER_INPUT" })}\n`);

  const saved = await updateSettings(statePath, {
    enabled: true,
    provider: "codex",
    providerDefaults: {
      claude: { model: "claude-opus-5-5", effort: "high" },
      gemini: { model: "gemini-4-carbon", effort: "high" },
      codex: { model: "gpt-6.2-astra", effort: "ultra" },
    },
  });
  assert.equal(saved.provider, "codex");
  assert.equal(saved.model, "gpt-6.2-astra");
  assert.equal(saved.effort, "ultra");
  assert.equal(saved.providerDefaults.claude.model, "claude-opus-5-5");

  const partial = await updateCatalog(statePath, {
    claude: null,
    gemini: null,
    codex: [{
      key: "gpt-6.3-sol",
      label: "6.3 Sol",
      fullLabel: "GPT-6.3-Sol",
      efforts: [{ key: "ultra", id: "gpt-6.3-sol@ultra" }],
    }],
  });
  assert.ok(partial.catalog.claude.some((m) => m.key === "claude-opus-5-5"));
  assert.ok(partial.catalog.gemini.some((m) => m.key === "gemini-4-carbon"));
  assert.deepEqual(partial.catalog.codex.map((m) => m.key), ["gpt-6.3-sol"]);

  const hookRes = await handlePreInvocation({
    conversationId: "conv-codex",
    lastUserInput: "检查多租户隔离",
    transcriptPath,
    invocationNum: 0,
  }, { statePath, uuid: () => "req-codex-1" });
  const msg = hookRes.injectSteps[0].systemMessage.systemMessage;
  assert.match(msg, /gpt-6\.3-sol/);
  assert.match(msg, /action="run_cli_review"/);
  assert.match(msg, /req-codex-1-r1/);
  assert.match(msg, /不要启动 Antigravity Swarm/);
});

test("footer widget exposes 3-provider quick switcher and preserves per-provider presets across pure switches", async (t) => {
  const widgetBundle = await readFile(new URL("../plugin/dist/footer-widget.js", import.meta.url), "utf8");
  assert.match(widgetBundle, /provider-tabs/);
  assert.match(widgetBundle, /provider-indicator/);
  assert.match(widgetBundle, /provider-icon/);
  assert.match(widgetBundle, /data-brand="claude"/);
  assert.match(widgetBundle, /data-brand="gemini"/);
  assert.match(widgetBundle, /data-brand="codex"/);
  assert.match(widgetBundle, /name="provider"\s+value="claude"/);
  assert.match(widgetBundle, /name="provider"\s+value="gemini"/);
  assert.match(widgetBundle, /name="provider"\s+value="codex"/);
  assert.match(widgetBundle, /provider:\s*state\.provider/);

  const dir = await mkdtemp(join(tmpdir(), "rd-footer-switch-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "state.json");

  await updateSettings(statePath, {
    enabled: true,
    provider: "claude",
    model: "claude-opus-5-5",
    effort: "high",
  });

  // Pure provider switch to Gemini (uses Gemini default, then adjusts to 4 Carbon x Med? -> High)
  const toGemini = await updateSettings(statePath, { provider: "gemini", enabled: true, focus: "" });
  assert.equal(toGemini.provider, "gemini");
  assert.equal(toGemini.model, "gemini-4-neon");
  assert.equal(toGemini.providerDefaults.claude.model, "claude-opus-5-5");

  await updateSettings(statePath, { provider: "gemini", model: "gemini-4-carbon", effort: "high" });

  // Pure provider switch to Codex GPT, then pick Astra Ultra
  const toCodex = await updateSettings(statePath, { provider: "codex", enabled: true, focus: "" });
  assert.equal(toCodex.provider, "codex");
  assert.equal(toCodex.model, "gpt-6.2-sol");
  assert.equal(toCodex.effort, "medium");

  await updateSettings(statePath, { provider: "codex", model: "gpt-6.2-astra", effort: "ultra" });

  // Pure provider switch back to Claude restores opus-5-5 high; back to Gemini restores carbon high; back to Codex restores astra ultra
  const backClaude = await updateSettings(statePath, { provider: "claude" });
  assert.equal(backClaude.model, "claude-opus-5-5");
  assert.equal(backClaude.effort, "high");

  const backGemini = await updateSettings(statePath, { provider: "gemini" });
  assert.equal(backGemini.model, "gemini-4-carbon");
  assert.equal(backGemini.effort, "high");

  const backCodex = await updateSettings(statePath, { provider: "codex" });
  assert.equal(backCodex.model, "gpt-6.2-astra");
  assert.equal(backCodex.effort, "ultra");
});
