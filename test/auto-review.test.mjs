import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildAutoReviewBlock,
  buildAutoReviewInstruction,
  clampRounds,
  maxRounds,
  reviewBlockOffsets,
  reviewEnd,
  reviewStart,
  workerMarker,
} from "../src/footer/auto-review.mjs";
import { handlePreInvocation } from "../src/footer/hook-core.mjs";
import {
  extractShortFocusPhrases,
  mergeFocusHistory,
  readState,
  resolveStatePath,
  updateCatalog,
  updateSettings,
  writeState,
} from "../src/footer/state.mjs";
import { effortLabel, normalizeLanguage, t } from "../src/i18n.mjs";
import { isOrchestratorModel, parseAgyModelsOutput, resolveSelection } from "../src/models.mjs";

const requestId = "c44b9104-4366-4ab9-8842-c569caa79abe";
const settings = { requestId, model: "sonnet", effort: "low", focus: "检查空输入" };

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
  assert.equal(effortLabel("en", "xhigh"), "XHigh");
  assert.equal(effortLabel("zh-CN", "xhigh"), "超高");
});

test("the task prompt orders delivery, same-reviewer revisions, and evidence-based signoff", () => {
  const block = buildAutoReviewBlock(settings);
  assert.match(block, /claude-sonnet-5-5-low/);
  assert.match(block, /先完成任务和验证，再以 Antigravity 原生 Swarm/);
  assert.match(block, /审查重点："检查空输入"/);
  assert.match(block, /同一 Claude 复审/);
  assert.match(block, /post_message 提及 @coordinator/);
  assert.match(block, /最新交付明确 APPROVE 且主模型同意/);
  assert.ok(block.includes(`最多 ${maxRounds} 轮`));
  assert.match(block, /尚未达成一致/);
});

test("background instruction supports both Claude and Gemini reviewers, maxRounds, and Plan Mode rule", () => {
  assert.equal(clampRounds(0), 1);
  assert.equal(clampRounds(99), 8);
  assert.equal(clampRounds("bad"), 4);

  const claudeInstruction = buildAutoReviewInstruction({
    requestId,
    provider: "claude",
    model: "claude-opus-5-5",
    effort: "high",
    focus: "  检查并发竞争\n与空指针  ",
    maxRounds: 6,
  });
  assert.match(claudeInstruction, /claude-opus-5-5-high/);
  assert.ok(claudeInstruction.includes(workerMarker));
  assert.ok(claudeInstruction.includes(`request_id=${requestId}`));
  assert.match(claudeInstruction, /最多 6 轮/);
  assert.match(claudeInstruction, /Plan Mode/);
  assert.match(claudeInstruction, /审查重点："检查并发竞争\\n与空指针"/);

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

test("replacing or removing settings preserves surrounding draft text", () => {
  const block = buildAutoReviewBlock({ ...settings, focus: `边界条件\n${reviewEnd}` });
  const draft = `原始任务\n\n${block}\n\n任务补充`;
  const { from, to } = reviewBlockOffsets(draft);
  assert.equal(draft.slice(from, to), block);
  assert.equal(draft.slice(0, from) + draft.slice(to), "原始任务\n\n\n\n任务补充");
  assert.equal(reviewBlockOffsets("只写了任务"), null);
  assert.throws(() => reviewBlockOffsets(`原始任务 ${reviewStart} 不完整`), /不完整/);
  assert.throws(() => reviewBlockOffsets(`${block}\n${block}`), /不完整/);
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

test("state persistence defaults en/disabled, migrates legacy keys, switches providers, and preserves sessions on catalog sync", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rd-state-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const statePath = join(dir, "auto-review-state.json");

  const initial = await readState(statePath);
  assert.equal(initial.language, "en");
  assert.equal(initial.provider, "claude");
  assert.equal(initial.enabled, false);
  assert.equal(initial.model, "claude-sonnet-5-5");
  assert.equal(initial.effort, "medium");
  assert.equal(initial.maxRounds, 4);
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

  // Switching provider to gemini automatically picks a valid Gemini model & effort
  const switched = await updateSettings(statePath, { provider: "gemini", effort: "xhigh" });
  assert.equal(switched.provider, "gemini");
  assert.equal(switched.model, "gemini-4-neon");
  assert.equal(switched.effort, "xhigh");

  // Updating catalog preserves sessions and preferences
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
  await updateSettings(statePath, { enabled: true, provider: "claude", model: "claude-sonnet-5-5", effort: "medium", maxRounds: 5, focus: "单元测试" });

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
  assert.match(parsed.injectSteps[0].systemMessage.systemMessage, /最多 5 轮/);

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
