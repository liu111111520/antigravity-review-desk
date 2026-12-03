import { App, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import packageInfo from "../package.json" with { type: "json" };
import { normalizeMaxRounds } from "./footer/auto-review.mjs";
import { effortLabel, normalizeLanguage, t } from "./i18n.mjs";
import { DEFAULT_CATALOG, normalizeCatalog, PROVIDERS, resolveSelection } from "./models.mjs";
import { isClaudeQuotaExhausted } from "./quota.mjs";
import { buildDispatchMessage, reviewModel, SEVERITIES, VERDICTS } from "./review.mjs";

const app = new App({ name: "Review Desk", version: packageInfo.version }, {});
const byId = (id) => document.getElementById(id);

const connection = byId("connection");
const saveBadge = byId("save-badge");
const tabsNav = document.querySelector(".tabs");
const tabSettings = byId("tab-settings");
const tabReview = byId("tab-review");
const panelSettings = byId("panel-settings");
const panelReview = byId("panel-review");

// Settings elements
const settingsControls = byId("settings-controls");
const settingEnabled = byId("setting-enabled");
const settingLangSeg = byId("setting-lang-seg");
const settingProviderSeg = byId("setting-provider-seg");
const settingFallback = byId("setting-fallback");
const quotaStatusPill = byId("quota-status-pill");
const refreshModelsBtn = byId("refresh-models");
const providerPresets = {
  claude: {
    card: byId("preset-claude"),
    badge: byId("claude-role-badge"),
    modelSeg: byId("claude-model-seg"),
    effortWrap: byId("claude-effort-wrap"),
    effortInput: byId("claude-effort"),
    effortBadge: byId("claude-effort-badge"),
    effortDots: byId("claude-effort-dots"),
    effortTicks: byId("claude-effort-ticks"),
    efforts: [],
  },
  gemini: {
    card: byId("preset-gemini"),
    badge: byId("gemini-role-badge"),
    modelSeg: byId("gemini-model-seg"),
    effortWrap: byId("gemini-effort-wrap"),
    effortInput: byId("gemini-effort"),
    effortBadge: byId("gemini-effort-badge"),
    effortDots: byId("gemini-effort-dots"),
    effortTicks: byId("gemini-effort-ticks"),
    efforts: [],
  },
};
const settingRounds = byId("setting-rounds");
const settingRoundsBadge = byId("setting-rounds-badge");
const roundsWrap = byId("rounds-wrap");
const historyChipsEl = byId("history-chips");
const historyEmptyEl = byId("history-empty");
const clearHistoryBtn = byId("clear-history");
const settingsFeedback = byId("settings-feedback");
const roundSteps = [...document.querySelectorAll(".step-btn")];

// Single-shot review elements
const form = byId("review-form");
const controls = byId("review-controls");
const reviewModelSelect = byId("model");
const reviewEffortSelect = byId("effort");
const reviewFocusEl = byId("focus");
const submit = byId("submit");
const feedback = byId("feedback");
const report = byId("report");

let isConnected = false;
let canSendMessage = false;
let pending;
let reminder;
let saveBadgeTimer;
let lastResult;
let reviewSelectTouched = false;

let activeSettings = {
  language: "en",
  provider: "claude",
  enabled: false,
  model: "claude-sonnet-5-5",
  effort: "medium",
  providerDefaults: {
    claude: { model: "claude-sonnet-5-5", effort: "medium" },
    gemini: { model: "gemini-4-neon", effort: "medium" },
  },
  fallbackToGeminiOnQuota: true,
  quota: null,
  maxRounds: "auto",
  focusHistory: [],
  catalog: DEFAULT_CATALOG,
};

function lang() {
  return normalizeLanguage(activeSettings.language);
}

function updateTheme(context) {
  if (context?.theme) document.documentElement.dataset.theme = context.theme;
  if (context?.styles?.variables) applyHostStyleVariables(context.styles.variables);
}

function switchTab(target) {
  const isSettings = target === "settings";
  tabsNav.style.setProperty("--tab-index", isSettings ? "0" : "1");
  tabSettings.setAttribute("aria-selected", String(isSettings));
  tabReview.setAttribute("aria-selected", String(!isSettings));
  panelSettings.hidden = !isSettings;
  panelReview.hidden = isSettings;
}

tabSettings.addEventListener("click", () => switchTab("settings"));
tabReview.addEventListener("click", () => switchTab("review"));

function notify(message, isError = false) {
  feedback.hidden = !message;
  feedback.textContent = message;
  feedback.dataset.error = String(isError);
}

function notifySettings(message, isError = false) {
  settingsFeedback.hidden = !message;
  settingsFeedback.textContent = message;
  settingsFeedback.dataset.error = String(isError);
}

function flashBadge(textKey = "saved") {
  clearTimeout(saveBadgeTimer);
  saveBadge.textContent = t(lang(), textKey);
  saveBadge.hidden = false;
  saveBadgeTimer = setTimeout(() => { saveBadge.hidden = true; }, 1600);
}

function renderSingleReviewSelects() {
  const catalog = normalizeCatalog(activeSettings.catalog);
  const currentModel = reviewSelectTouched && reviewModelSelect.value ? reviewModelSelect.value : activeSettings.model;
  const currentEffort = reviewSelectTouched && reviewEffortSelect.value ? reviewEffortSelect.value : activeSettings.effort;

  const groups = [];
  for (const prov of PROVIDERS) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = prov === "claude" ? "Claude" : "Gemini";
    for (const m of catalog[prov]) {
      const opt = document.createElement("option");
      opt.value = m.key;
      opt.textContent = m.label;
      optgroup.append(opt);
    }
    groups.push(optgroup);
  }
  reviewModelSelect.replaceChildren(...groups);

  const resolved = resolveSelection(catalog, { model: currentModel, effort: currentEffort });
  reviewModelSelect.value = resolved.modelKey;
  syncSingleReviewEfforts(resolved.effortKey);
}

function syncSingleReviewEfforts(preferredEffort) {
  const catalog = normalizeCatalog(activeSettings.catalog);
  const resolved = resolveSelection(catalog, {
    model: reviewModelSelect.value,
    effort: preferredEffort || reviewEffortSelect.value,
  });
  const l = lang();
  reviewEffortSelect.replaceChildren(...resolved.model.efforts.map((ef) => {
    const opt = document.createElement("option");
    opt.value = ef.key;
    opt.textContent = effortLabel(l, ef.key);
    return opt;
  }));
  reviewEffortSelect.value = resolved.effortKey;
}

function applyTranslations() {
  const l = lang();
  document.documentElement.lang = l;
  byId("app-title").textContent = t(l, "appTitle");
  connection.textContent = isConnected ? t(l, "connected") : t(l, "disconnected");
  tabSettings.textContent = t(l, "tabSettings");
  tabReview.textContent = t(l, "tabReview");

  byId("lbl-auto-review").textContent = t(l, "autoReview");
  settingEnabled.setAttribute("aria-label", t(l, "autoReview"));
  byId("lbl-language").textContent = t(l, "language");
  byId("lbl-provider").textContent = t(l, "reviewerProvider");
  byId("lbl-quota-fallback").textContent = t(l, "quotaFallback");
  settingFallback.setAttribute("aria-label", t(l, "quotaFallback"));
  byId("lbl-claude-default").textContent = t(l, "claudeDefaultTitle");
  byId("lbl-gemini-default").textContent = t(l, "geminiDefaultTitle");
  byId("lbl-claude-effort").textContent = t(l, "thinking");
  byId("lbl-gemini-effort").textContent = t(l, "thinking");
  providerPresets.claude.effortTicks.setAttribute("aria-label", t(l, "thinking"));
  providerPresets.gemini.effortTicks.setAttribute("aria-label", t(l, "thinking"));
  refreshModelsBtn.setAttribute("aria-label", t(l, "refreshModels"));
  refreshModelsBtn.title = t(l, "refreshModels");
  byId("lbl-rounds").textContent = t(l, "maxRounds");
  byId("round-steps").setAttribute("aria-label", t(l, "maxRounds"));
  byId("step-round-auto").textContent = t(l, "roundsAuto");
  byId("lbl-saved-focus").textContent = t(l, "savedFocus");
  clearHistoryBtn.textContent = t(l, "clear");
  historyEmptyEl.textContent = t(l, "noSavedFocus");

  byId("lbl-review-model").textContent = t(l, "modelLabel");
  byId("lbl-review-effort").textContent = t(l, "effortLabel");
  byId("lbl-review-focus").textContent = t(l, "focusLabel");
  reviewFocusEl.placeholder = t(l, "focusPlaceholder");
  byId("lbl-route-summary").textContent = t(l, "methodSummary");
  byId("lbl-route").textContent = t(l, "routeLabel");
  byId("opt-route-app").textContent = t(l, "routeApp");
  byId("opt-route-cli").textContent = t(l, "routeCli");
  submit.textContent = pending ? t(l, "waitingReview") : t(l, "submitReview");
  if (isConnected && !canSendMessage && !pending && !lastResult) {
    notify(t(l, "sidebarHint"));
  }
}

function quotaReasonText(l, reason) {
  if (reason === "5h") return t(l, "reason5h");
  if (reason === "weekly") return t(l, "reasonWeekly");
  return t(l, "reasonBoth");
}

function renderProviderPreset(prov, catalog, l) {
  const refs = providerPresets[prov];
  const def = activeSettings.providerDefaults[prov];
  const resolved = resolveSelection(catalog, { provider: prov, model: def.model, effort: def.effort });
  const models = catalog[prov];
  const modelIdx = Math.max(0, models.findIndex((m) => m.key === resolved.modelKey));

  refs.modelSeg.dataset.wrap = String(models.length > 3 || models.length === 1);
  refs.modelSeg.style.setProperty("--seg-count", String(Math.max(1, models.length)));
  refs.modelSeg.style.setProperty("--seg-index", String(modelIdx));

  const pill = document.createElement("span");
  pill.className = "seg-pill";
  pill.setAttribute("aria-hidden", "true");
  refs.modelSeg.replaceChildren(
    pill,
    ...models.map((m) => {
      const label = document.createElement("label");
      label.className = "seg-item";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = `setting-${prov}-model`;
      input.value = m.key;
      input.checked = m.key === resolved.modelKey;
      const span = document.createElement("span");
      span.textContent = m.label;
      label.append(input, span);
      return label;
    }),
  );

  refs.efforts = resolved.model.efforts;
  refs.effortWrap.hidden = refs.efforts.length <= 1;
  const effortIdx = Math.max(0, refs.efforts.findIndex((e) => e.key === resolved.effortKey));
  const effortKey = refs.efforts[effortIdx]?.key ?? "medium";
  const efLabel = effortLabel(l, effortKey);

  refs.effortInput.min = "0";
  refs.effortInput.max = String(Math.max(1, refs.efforts.length - 1));
  refs.effortInput.value = String(effortIdx);
  refs.effortInput.setAttribute("aria-valuetext", efLabel);
  refs.effortWrap.dataset.effort = effortKey;
  refs.effortBadge.textContent = efLabel;
  const pct = refs.efforts.length > 1 ? (effortIdx / (refs.efforts.length - 1)) * 100 : 100;
  refs.effortInput.parentElement.style.setProperty("--progress", `${pct}%`);

  refs.effortDots.replaceChildren(...refs.efforts.map((_, idx) => {
    const dot = document.createElement("i");
    dot.dataset.active = String(idx <= effortIdx);
    return dot;
  }));

  refs.effortTicks.replaceChildren(...refs.efforts.map((ef, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tick";
    btn.dataset.active = String(idx === effortIdx);
    btn.textContent = effortLabel(l, ef.key);
    btn.addEventListener("click", () => {
      saveSettingsPatch({ providerDefaults: { [prov]: { effort: ef.key } } });
    });
    return btn;
  }));
}

function renderSettings(next) {
  if (!next || typeof next !== "object") return;
  const catalog = normalizeCatalog(next.catalog ?? activeSettings.catalog);
  const mergedDefaults = {
    claude: { ...activeSettings.providerDefaults.claude, ...(next.providerDefaults?.claude || {}) },
    gemini: { ...activeSettings.providerDefaults.gemini, ...(next.providerDefaults?.gemini || {}) },
  };
  const merged = { ...activeSettings, ...next, providerDefaults: mergedDefaults, catalog };
  const nextProv = PROVIDERS.includes(merged.provider) ? merged.provider : "claude";
  if (next.provider && next.provider !== activeSettings.provider) {
    if (!Object.hasOwn(next, "model")) merged.model = mergedDefaults[nextProv].model;
    if (!Object.hasOwn(next, "effort")) merged.effort = mergedDefaults[nextProv].effort;
  } else if (next.providerDefaults?.[nextProv]) {
    if (!Object.hasOwn(next, "model") && Object.hasOwn(next.providerDefaults[nextProv], "model")) {
      merged.model = mergedDefaults[nextProv].model;
    }
    if (!Object.hasOwn(next, "effort") && Object.hasOwn(next.providerDefaults[nextProv], "effort")) {
      merged.effort = mergedDefaults[nextProv].effort;
    }
  }
  const resolved = resolveSelection(catalog, {
    provider: nextProv,
    model: merged.model,
    effort: merged.effort,
  });
  const claudeResolved = resolveSelection(catalog, {
    provider: "claude",
    model: mergedDefaults.claude.model,
    effort: mergedDefaults.claude.effort,
  });
  const geminiResolved = resolveSelection(catalog, {
    provider: "gemini",
    model: mergedDefaults.gemini.model,
    effort: mergedDefaults.gemini.effort,
  });
  const syncedDefaults = {
    claude: { model: claudeResolved.modelKey, effort: claudeResolved.effortKey },
    gemini: { model: geminiResolved.modelKey, effort: geminiResolved.effortKey },
  };
  syncedDefaults[resolved.provider] = { model: resolved.modelKey, effort: resolved.effortKey };

  activeSettings = {
    ...merged,
    language: normalizeLanguage(merged.language),
    provider: resolved.provider,
    model: resolved.modelKey,
    effort: resolved.effortKey,
    providerDefaults: syncedDefaults,
    fallbackToGeminiOnQuota: merged.fallbackToGeminiOnQuota !== false,
  };

  const l = lang();
  applyTranslations();

  settingEnabled.setAttribute("aria-checked", String(Boolean(activeSettings.enabled)));
  settingFallback.setAttribute("aria-checked", String(Boolean(activeSettings.fallbackToGeminiOnQuota)));

  const langIdx = activeSettings.language === "zh-CN" ? 1 : 0;
  settingLangSeg.style.setProperty("--seg-index", String(langIdx));
  const langInput = settingLangSeg.querySelector(`input[value="${activeSettings.language}"]`);
  if (langInput) langInput.checked = true;

  const provIdx = activeSettings.provider === "gemini" ? 1 : 0;
  settingProviderSeg.style.setProperty("--seg-index", String(provIdx));
  const provInput = settingProviderSeg.querySelector(`input[value="${activeSettings.provider}"]`);
  if (provInput) provInput.checked = true;

  const quotaStatus = activeSettings.fallbackToGeminiOnQuota
    ? isClaudeQuotaExhausted(activeSettings.quota)
    : { exhausted: false, reason: null };
  quotaStatusPill.hidden = !quotaStatus.exhausted;
  if (quotaStatus.exhausted) {
    quotaStatusPill.textContent = t(l, "quotaExhaustedPill", { reason: quotaReasonText(l, quotaStatus.reason) });
  }

  for (const prov of PROVIDERS) {
    renderProviderPreset(prov, catalog, l);
  }
  const claudeActive = activeSettings.provider === "claude";
  providerPresets.claude.card.dataset.active = String(claudeActive);
  providerPresets.gemini.card.dataset.active = String(!claudeActive);
  providerPresets.claude.badge.hidden = !claudeActive;
  providerPresets.claude.badge.dataset.role = "active";
  providerPresets.claude.badge.textContent = t(l, "badgeActive");
  if (!claudeActive) {
    providerPresets.gemini.badge.hidden = false;
    providerPresets.gemini.badge.dataset.role = "active";
    providerPresets.gemini.badge.textContent = t(l, "badgeActive");
  } else if (activeSettings.fallbackToGeminiOnQuota) {
    providerPresets.gemini.badge.hidden = false;
    providerPresets.gemini.badge.dataset.role = "fallback";
    providerPresets.gemini.badge.textContent = t(l, "badgeFallback");
  } else {
    providerPresets.gemini.badge.hidden = true;
  }

  // Max rounds ("auto" or 1..8)
  const rounds = normalizeMaxRounds(activeSettings.maxRounds);
  const isAutoRounds = rounds === "auto";
  const roundsLabel = isAutoRounds
    ? t(l, "roundsAutoBadge")
    : t(l, rounds === 1 ? "roundSingular" : "roundsValue", { n: rounds });
  settingRounds.value = isAutoRounds ? "0" : String(rounds);
  settingRounds.setAttribute("aria-valuetext", roundsLabel);
  settingRoundsBadge.textContent = roundsLabel;
  roundsWrap.style.setProperty("--progress", isAutoRounds ? "0%" : `${(rounds / 8) * 100}%`);
  roundSteps.forEach((btn) => { btn.dataset.active = String(btn.dataset.round === String(rounds)); });

  // Focus history
  const list = Array.isArray(activeSettings.focusHistory) ? activeSettings.focusHistory : [];
  clearHistoryBtn.hidden = list.length === 0;
  historyEmptyEl.hidden = list.length > 0;
  historyChipsEl.hidden = list.length === 0;
  historyChipsEl.replaceChildren(...list.map((phrase) => {
    const chip = document.createElement("span");
    chip.className = "history-chip";
    const text = document.createElement("span");
    text.textContent = phrase;
    const del = document.createElement("button");
    del.type = "button";
    del.setAttribute("aria-label", `Remove ${phrase}`);
    del.textContent = "×";
    del.addEventListener("click", () => {
      saveSettingsPatch({ focusHistory: list.filter((item) => item !== phrase) });
    });
    chip.append(text, del);
    return chip;
  }));

  renderSingleReviewSelects();
}

async function saveSettingsPatch(patch) {
  renderSettings(patch);
  notifySettings("");
  try {
    const res = await app.callServerTool({
      name: "review_desk_settings",
      arguments: { action: "save", ...patch },
    });
    const saved = res?.structuredContent?.settings;
    if (saved) renderSettings(saved);
    flashBadge("saved");
  } catch {
    notifySettings(t(lang(), "saveFailed"), true);
  }
}

async function loadSettings() {
  try {
    const res = await app.callServerTool({
      name: "review_desk_settings",
      arguments: { action: "get" },
    });
    const loaded = res?.structuredContent?.settings;
    if (loaded) renderSettings(loaded);
  } catch {
    notifySettings(t(lang(), "loadFailed"), true);
  }
}

settingEnabled.addEventListener("click", () => {
  saveSettingsPatch({ enabled: !activeSettings.enabled });
});

settingLangSeg.addEventListener("change", (event) => {
  const val = event.target?.value;
  if (val === "en" || val === "zh-CN") saveSettingsPatch({ language: val });
});

settingProviderSeg.addEventListener("change", (event) => {
  const val = event.target?.value;
  if (PROVIDERS.includes(val)) {
    saveSettingsPatch({ provider: val });
  }
});

settingFallback.addEventListener("click", () => {
  saveSettingsPatch({ fallbackToGeminiOnQuota: !activeSettings.fallbackToGeminiOnQuota });
});

for (const prov of PROVIDERS) {
  const refs = providerPresets[prov];
  refs.modelSeg.addEventListener("change", (event) => {
    const val = event.target?.value;
    if (val) saveSettingsPatch({ providerDefaults: { [prov]: { model: val } } });
  });
  refs.effortInput.addEventListener("input", () => {
    const ef = refs.efforts[Number(refs.effortInput.value)];
    if (ef) renderSettings({ providerDefaults: { [prov]: { effort: ef.key } } });
  });
  refs.effortInput.addEventListener("change", () => {
    const ef = refs.efforts[Number(refs.effortInput.value)];
    if (ef) saveSettingsPatch({ providerDefaults: { [prov]: { effort: ef.key } } });
  });
}

refreshModelsBtn.addEventListener("click", async () => {
  if (refreshModelsBtn.dataset.loading === "true") return;
  refreshModelsBtn.dataset.loading = "true";
  notifySettings("");
  try {
    const res = await app.callServerTool({
      name: "review_desk_settings",
      arguments: { action: "refresh_models" },
    });
    if (res?.isError) {
      notifySettings(t(lang(), "refreshFailed"), true);
    } else if (res?.structuredContent?.settings) {
      renderSettings(res.structuredContent.settings);
      flashBadge("refreshed");
    }
  } catch {
    notifySettings(t(lang(), "refreshFailed"), true);
  } finally {
    delete refreshModelsBtn.dataset.loading;
  }
});

settingRounds.addEventListener("input", () => {
  const val = Number(settingRounds.value);
  renderSettings({ maxRounds: val === 0 ? "auto" : val });
});
settingRounds.addEventListener("change", () => {
  const val = Number(settingRounds.value);
  saveSettingsPatch({ maxRounds: val === 0 ? "auto" : val });
});

for (const btn of roundSteps) {
  btn.addEventListener("click", () => {
    const raw = btn.dataset.round;
    if (raw === "auto") {
      saveSettingsPatch({ maxRounds: "auto" });
      return;
    }
    const val = Number(raw);
    if (val >= 1 && val <= 8) saveSettingsPatch({ maxRounds: val });
  });
}

clearHistoryBtn.addEventListener("click", () => {
  saveSettingsPatch({ focusHistory: [] });
});

reviewModelSelect.addEventListener("change", () => {
  reviewSelectTouched = true;
  syncSingleReviewEfforts();
});
reviewEffortSelect.addEventListener("change", () => {
  reviewSelectTouched = true;
});

// Single-shot review logic
function setPending(id) {
  pending = id;
  submit.disabled = Boolean(id);
  submit.textContent = id ? t(lang(), "waitingReview") : t(lang(), "submitReview");
  clearTimeout(reminder);
  if (id) {
    reminder = setTimeout(() => {
      setPending(undefined);
      notify(t(lang(), "waitTimeout"));
    }, 5 * 60 * 1000);
  }
}

function showReport(result) {
  lastResult = result;
  const l = lang();
  const verdict = byId("verdict");
  verdict.textContent = VERDICTS[result.report.verdict];
  verdict.dataset.verdict = result.report.verdict;
  const label = reviewModel(result.model, result.effort, activeSettings.catalog).label;
  byId("result-model").textContent = result.fallbackFrom ? `${label}${t(l, "fallbackSuffix")}` : label;
  byId("result-summary").textContent = result.report.summary;
  const items = result.report.findings.map((finding) => {
    const entry = document.createElement("li");
    const location = document.createElement("strong");
    location.textContent = `${SEVERITIES[finding.severity]} · ${finding.location}`;
    const issue = document.createElement("p");
    issue.textContent = finding.issue;
    const advice = document.createElement("p");
    advice.textContent = `${t(l, "recommendation")}${finding.recommendation}`;
    entry.append(location, issue, advice);
    return entry;
  });
  byId("findings").replaceChildren(...items);
  byId("result-source").textContent = result.route === "app"
    ? `Swarm · ${result.source}`
    : t(l, "sourceCli");
  report.hidden = false;
}

app.onhostcontextchanged = updateTheme;
app.ontoolresult = ({ structuredContent: result, content, isError }) => {
  if (!result) {
    if (isError) {
      setPending(undefined);
      notify(content?.find(({ type }) => type === "text")?.text || t(lang(), "noResult"), true);
    }
    return;
  }
  if (result.state === "ready" || result.state === "settings" || (pending && pending !== result.requestId)) return;
  setPending(undefined);
  if (result.state === "complete") {
    notify("");
    showReport(result);
  } else if (result.state === "error") {
    report.hidden = true;
    notify(result.message || t(lang(), "noResult"), true);
  }
};

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (pending || controls.disabled) return;
  const id = crypto.randomUUID();
  const chosenModel = reviewModelSelect.value;
  const chosenResolved = resolveSelection(activeSettings.catalog, {
    model: chosenModel,
    effort: reviewEffortSelect.value,
  });
  const geminiDefault = activeSettings.providerDefaults?.gemini || {};
  const fallbackModel = chosenResolved.provider === "claude" && activeSettings.fallbackToGeminiOnQuota
    ? reviewModel(geminiDefault.model || "gemini-4-neon", geminiDefault.effort || "medium", activeSettings.catalog)
    : null;
  const quotaExhausted = Boolean(fallbackModel && isClaudeQuotaExhausted(activeSettings.quota).exhausted);
  const text = buildDispatchMessage({
    requestId: id,
    effort: reviewEffortSelect.value,
    model: chosenModel,
    route: byId("route").value,
    focus: reviewFocusEl.value.trim(),
    catalog: activeSettings.catalog,
    fallbackModel,
    quotaExhausted,
  });
  report.hidden = true;
  setPending(id);
  notify(t(lang(), "requestedReview"));
  try {
    const result = await app.sendMessage({ role: "user", content: [{ type: "text", text }] });
    if (result.isError) throw new Error("Rejected");
  } catch {
    if (pending !== id) return;
    setPending(undefined);
    notify(t(lang(), "sendFailed"), true);
  }
});

renderSettings(activeSettings);

app.connect().then(async () => {
  isConnected = true;
  updateTheme(app.getHostContext());
  connection.dataset.connected = "true";
  settingsControls.disabled = false;
  canSendMessage = Boolean(app.getHostCapabilities()?.message);
  controls.disabled = !canSendMessage;
  applyTranslations();
  await loadSettings();
}).catch(() => {
  isConnected = false;
  connection.textContent = t(lang(), "disconnected");
  notifySettings(t(lang(), "openInAntigravity"), true);
});
