import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import lockfile from "proper-lockfile";
import { DEFAULT_LANGUAGE, normalizeLanguage } from "../i18n.mjs";
import {
  DEFAULT_CATALOG,
  LEGACY_MODEL_MAP,
  normalizeCatalog,
  PROVIDERS,
  providerOfModel,
  resolveSelection,
} from "../models.mjs";
import { normalizeQuota } from "../quota.mjs";
import { defaultMaxRounds, maxFocusLength, normalizeMaxRounds } from "./auto-review.mjs";

export const MAX_HISTORY_PHRASE_LEN = 18;
export const MAX_HISTORY_INPUT_LEN = 36;
export const MAX_HISTORY_ITEMS = 8;

export const DEFAULT_SETTINGS = {
  language: DEFAULT_LANGUAGE,
  provider: "claude",
  enabled: false,
  model: "claude-sonnet-5-5",
  effort: "medium",
  providerDefaults: {
    claude: { model: "claude-sonnet-5-5", effort: "medium" },
    gemini: { model: "gemini-4-neon", effort: "medium" },
    codex: { model: "gpt-6.2-sol", effort: "medium" },
  },
  fallbackToGeminiOnQuota: true,
  quota: null,
  focus: "",
  maxRounds: defaultMaxRounds,
  focusHistory: [],
  catalog: DEFAULT_CATALOG,
};

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 100;

export function resolveStatePath({ env = process.env } = {}) {
  if (typeof env?.REVIEW_DESK_STATE_PATH === "string" && env.REVIEW_DESK_STATE_PATH.trim()) {
    return env.REVIEW_DESK_STATE_PATH.trim();
  }
  if (typeof env?.ANTIGRAVITY_EXECUTABLE_DATA_DIR === "string" && env.ANTIGRAVITY_EXECUTABLE_DATA_DIR.trim()) {
    return join(env.ANTIGRAVITY_EXECUTABLE_DATA_DIR.trim(), "auto-review-state.json");
  }
  return join(homedir(), ".gemini", "antigravity", "sidecar_data", "review-desk", "footer", "data", "auto-review-state.json");
}

function sanitizeHistoryList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const phrase = item.replace(/\s+/g, " ").trim();
    if (phrase.length < 2 || phrase.length > MAX_HISTORY_PHRASE_LEN) continue;
    if (/[。！？]/.test(phrase)) continue;
    if (seen.has(phrase)) continue;
    seen.add(phrase);
    out.push(phrase);
    if (out.length >= MAX_HISTORY_ITEMS) break;
  }
  return out;
}

export function extractShortFocusPhrases(raw) {
  if (typeof raw !== "string") return [];
  const trimmed = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").trim();
  if (!trimmed || trimmed.length > MAX_HISTORY_INPUT_LEN) return [];
  if (trimmed.length > MAX_HISTORY_PHRASE_LEN && /[。！？;；]/.test(trimmed)) return [];
  const parts = trimmed.split(/[、,，\n]+/);
  const seen = new Set();
  const result = [];
  for (const part of parts) {
    const phrase = part.trim();
    if (phrase.length < 2 || phrase.length > MAX_HISTORY_PHRASE_LEN) continue;
    if (/[。！？]/.test(phrase)) continue;
    if (seen.has(phrase)) continue;
    seen.add(phrase);
    result.push(phrase);
  }
  return result;
}

export function mergeFocusHistory(existing = [], incomingFocus = "") {
  const cleanExisting = sanitizeHistoryList(existing);
  const extracted = extractShortFocusPhrases(incomingFocus);
  if (extracted.length === 0) return cleanExisting;
  const seen = new Set();
  const merged = [];
  for (const item of [...extracted, ...cleanExisting]) {
    if (seen.has(item)) continue;
    seen.add(item);
    merged.push(item);
    if (merged.length >= MAX_HISTORY_ITEMS) break;
  }
  return merged;
}

function sanitizeProviderDefaults(catalog, rawDefaults = {}) {
  const result = {};
  for (const prov of PROVIDERS) {
    const rawEntry = rawDefaults?.[prov];
    const rawM = typeof rawEntry?.model === "string" ? rawEntry.model.trim() : "";
    const mappedM = LEGACY_MODEL_MAP[rawM] || rawM;
    const seed = DEFAULT_SETTINGS.providerDefaults[prov];
    const resolved = resolveSelection(catalog, {
      provider: prov,
      model: mappedM || seed.model,
      effort: rawEntry?.effort ?? seed.effort,
    });
    result[prov] = { model: resolved.modelKey, effort: resolved.effortKey };
  }
  return result;
}

export function sanitizeSettings(raw = {}) {
  const catalog = normalizeCatalog(raw?.catalog);
  const rawModel = typeof raw?.model === "string" ? raw.model.trim() : "";
  const mappedModel = LEGACY_MODEL_MAP[rawModel] || rawModel;
  const provider = PROVIDERS.includes(raw?.provider)
    ? raw.provider
    : (mappedModel ? providerOfModel(mappedModel) : DEFAULT_SETTINGS.provider);
  const providerDefaults = sanitizeProviderDefaults(catalog, raw?.providerDefaults);
  const resolved = resolveSelection(catalog, {
    provider,
    model: mappedModel || providerDefaults[provider].model,
    effort: raw?.effort ?? providerDefaults[provider].effort,
  });
  providerDefaults[resolved.provider] = {
    model: resolved.modelKey,
    effort: resolved.effortKey,
  };
  return {
    language: normalizeLanguage(raw?.language),
    provider: resolved.provider,
    enabled: Boolean(raw?.enabled),
    model: resolved.modelKey,
    effort: resolved.effortKey,
    providerDefaults,
    fallbackToGeminiOnQuota: raw?.fallbackToGeminiOnQuota === undefined ? true : Boolean(raw.fallbackToGeminiOnQuota),
    quota: normalizeQuota(raw?.quota),
    focus: typeof raw?.focus === "string"
      ? raw.focus.replace(/\r\n?/g, "\n").trim().slice(0, maxFocusLength)
      : "",
    maxRounds: normalizeMaxRounds(raw?.maxRounds),
    focusHistory: sanitizeHistoryList(raw?.focusHistory),
    catalog,
  };
}

function sanitizeSessions(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const entries = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!id || Object.hasOwn(Object.prototype, id) || !value || typeof value !== "object") continue;
    entries[id] = {
      lastTurnKey: typeof value.lastTurnKey === "string" ? value.lastTurnKey : "",
      lastRequestId: typeof value.lastRequestId === "string" ? value.lastRequestId : "",
      updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
    };
  }
  return entries;
}

function pruneSessions(sessions, now = Date.now()) {
  const cutoff = now - SESSION_TTL_MS;
  const fresh = Object.entries(sessions)
    .filter(([, entry]) => (entry?.updatedAt ?? 0) >= cutoff)
    .sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0))
    .slice(0, MAX_SESSIONS);
  return Object.fromEntries(fresh);
}

export function publicSettings(state) {
  const settings = sanitizeSettings(state);
  return {
    ...settings,
    updatedAt: Number.isFinite(state?.updatedAt) ? state.updatedAt : 0,
  };
}

export async function readState(statePath) {
  try {
    const raw = (await readFile(statePath, "utf8")).replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      ...sanitizeSettings(parsed),
      updatedAt: Number.isFinite(parsed?.updatedAt) ? parsed.updatedAt : 0,
      sessions: sanitizeSessions(parsed?.sessions),
    };
  } catch {
    return {
      version: 1,
      ...sanitizeSettings(DEFAULT_SETTINGS),
      updatedAt: 0,
      sessions: {},
    };
  }
}

export async function writeState(statePath, state) {
  const now = Date.now();
  const payload = {
    version: 1,
    ...sanitizeSettings(state),
    updatedAt: Number.isFinite(state?.updatedAt) ? state.updatedAt : now,
    sessions: pruneSessions(sanitizeSessions(state?.sessions), now),
  };
  await mkdir(dirname(statePath), { recursive: true });
  const json = JSON.stringify(payload, null, 2);
  const tmp = `${statePath}.${process.pid}.${now}.${Math.random().toString(16).slice(2, 8)}.tmp`;
  try {
    await writeFile(tmp, json, { encoding: "utf8", mode: 0o600, flag: "wx" });
    for (let attempt = 0; ; attempt += 1) {
      try {
        await rename(tmp, statePath);
        break;
      } catch (error) {
        if (attempt >= 5 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
        await delay(30 * (attempt + 1));
      }
    }
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
  return payload;
}

export async function mutateState(statePath, change) {
  await mkdir(dirname(statePath), { recursive: true });
  const unlock = await lockfile.lock(statePath, {
    realpath: false,
    stale: 20_000,
    retries: { retries: 18, minTimeout: 20, maxTimeout: 100, randomize: true },
  });
  try {
    const current = await readState(statePath);
    const next = change(current);
    return next ? await writeState(statePath, next) : null;
  } finally {
    await unlock();
  }
}

export async function updateSettings(statePath, patch = {}, { recordFocus = false } = {}) {
  const saved = await mutateState(statePath, (current) => {
    const mergedDefaults = Object.fromEntries(
      PROVIDERS.map((prov) => [prov, { ...current.providerDefaults[prov], ...(patch.providerDefaults?.[prov] || {}) }]),
    );
    const merged = { ...current, ...patch, providerDefaults: mergedDefaults };
    const nextProvider = PROVIDERS.includes(patch.provider) ? patch.provider : current.provider;
    if (patch.provider && patch.provider !== current.provider) {
      if (!Object.hasOwn(patch, "model")) merged.model = mergedDefaults[nextProvider].model;
      if (!Object.hasOwn(patch, "effort")) merged.effort = mergedDefaults[nextProvider].effort;
    } else if (patch.providerDefaults?.[nextProvider]) {
      if (!Object.hasOwn(patch, "model") && Object.hasOwn(patch.providerDefaults[nextProvider], "model")) {
        merged.model = mergedDefaults[nextProvider].model;
      }
      if (!Object.hasOwn(patch, "effort") && Object.hasOwn(patch.providerDefaults[nextProvider], "effort")) {
        merged.effort = mergedDefaults[nextProvider].effort;
      }
    }
    const next = sanitizeSettings(merged);
    if (recordFocus && !Object.hasOwn(patch, "focusHistory")) {
      next.focusHistory = mergeFocusHistory(current.focusHistory, next.focus);
    }
    return { ...current, ...next, updatedAt: Math.max(Date.now(), current.updatedAt + 1) };
  });
  return publicSettings(saved);
}

export async function updateCatalog(statePath, freshCatalog) {
  const saved = await mutateState(statePath, (current) => {
    const mergedCatalog = normalizeCatalog({
      claude: freshCatalog?.claude ?? current.catalog.claude,
      gemini: freshCatalog?.gemini ?? current.catalog.gemini,
      codex: freshCatalog?.codex ?? current.catalog.codex,
      updatedAt: Number.isFinite(freshCatalog?.updatedAt) ? freshCatalog.updatedAt : Date.now(),
    });
    const next = sanitizeSettings({ ...current, catalog: mergedCatalog });
    return { ...current, ...next, updatedAt: Math.max(Date.now(), current.updatedAt + 1) };
  });
  return publicSettings(saved);
}

export async function updateQuota(statePath, freshQuota) {
  return updateSettings(statePath, { quota: normalizeQuota(freshQuota) });
}
