import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  autoReviewSkill,
  buildAutoReviewInstruction,
  reviewStart,
  workerMarker,
} from "./auto-review.mjs";
import { mergeFocusHistory, mutateState, readState, resolveStatePath } from "./state.mjs";

const PANEL_DISPATCH_MARKER = "我从 Review Desk 发起了一次当前任务审查";

export function shouldSkipUserInput(text) {
  if (typeof text !== "string" || !text.trim()) return true;
  if (text.includes(workerMarker) || text.includes(reviewStart) || text.includes(autoReviewSkill)) {
    return true;
  }
  if (text.includes(PANEL_DISPATCH_MARKER)) return true;
  if (text.includes("request_id=") && text.includes("@coordinator")) return true;
  return false;
}

export async function inspectTranscript(transcriptPath) {
  if (typeof transcriptPath !== "string" || !transcriptPath.trim()) {
    return { status: "missing" };
  }
  let raw;
  try {
    raw = await readFile(transcriptPath.trim(), "utf8");
  } catch {
    return { status: "missing" };
  }
  const lines = raw.split(/\r?\n/);
  let parsedCount = 0;
  let userCount = 0;
  let lastUserEntry = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let entry;
    try {
      entry = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    parsedCount += 1;
    if (entry.type === "USER_INPUT") {
      userCount += 1;
      lastUserEntry = entry;
    }
  }
  if (parsedCount === 0) return { status: "missing" };
  if (!lastUserEntry) return { status: "non_human" };
  if (typeof lastUserEntry.source === "string" && lastUserEntry.source !== "USER_EXPLICIT") {
    return { status: "non_human" };
  }
  const turnRef = lastUserEntry.step_index ?? lastUserEntry.created_at ?? userCount;
  return { status: "human", turnKey: `step:${String(turnRef)}` };
}

export async function handlePreInvocation(payload, { env = process.env, statePath, uuid = randomUUID } = {}) {
  if (!payload || typeof payload !== "object") return {};

  const resolvedPath = statePath || resolveStatePath({ env });
  const state = await readState(resolvedPath);
  if (!state.enabled) return {};

  const conversationId = typeof payload.conversationId === "string" ? payload.conversationId.trim() : "";
  const lastUserInput = typeof payload.lastUserInput === "string" ? payload.lastUserInput : "";
  if (!conversationId || Object.hasOwn(Object.prototype, conversationId) || shouldSkipUserInput(lastUserInput)) return {};

  const transcript = await inspectTranscript(payload.transcriptPath);
  if (transcript.status === "non_human") return {};

  let turnKey;
  if (transcript.status === "human") {
    turnKey = transcript.turnKey;
  } else {
    const invocationNum = Number(payload.invocationNum ?? 0);
    if (invocationNum > 1) return {};
    const digest = createHash("sha256").update(lastUserInput.trim()).digest("hex").slice(0, 16);
    turnKey = `init:${String(payload.initialNumSteps ?? 0)}:${digest}`;
  }

  let instruction;
  const next = await mutateState(resolvedPath, (current) => {
    if (!current.enabled || current.sessions[conversationId]?.lastTurnKey === turnKey) return null;
    const requestId = uuid();
    instruction = buildAutoReviewInstruction({
      requestId,
      provider: current.provider,
      model: current.model,
      effort: current.effort,
      providerDefaults: current.providerDefaults,
      fallbackToGeminiOnQuota: current.fallbackToGeminiOnQuota,
      quota: current.quota,
      focus: current.focus,
      maxRounds: current.maxRounds,
      catalog: current.catalog,
    });
    const now = Date.now();
    return {
      ...current,
      focusHistory: mergeFocusHistory(current.focusHistory, current.focus),
      updatedAt: Math.max(now, current.updatedAt + 1),
      sessions: { ...current.sessions, [conversationId]: { lastTurnKey: turnKey, lastRequestId: requestId, updatedAt: now } },
    };
  });
  if (!next) return {};

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: instruction,
        },
      },
    ],
  };
}
