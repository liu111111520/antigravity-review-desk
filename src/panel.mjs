import { App, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import packageInfo from "../package.json" with { type: "json" };
import { effortLabel, normalizeLanguage, t } from "./i18n.mjs";
import { DEFAULT_CATALOG, normalizeCatalog, PROVIDERS, resolveSelection } from "./models.mjs";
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
const settingModelSeg = byId("setting-model-seg");
const refreshModelsBtn = byId("refresh-models");
const settingEffortCard = byId("setting-effort-card");
const settingEffort = byId("setting-effort");
const settingEffortBadge = byId("setting-effort-badge");
const settingEffortDots = byId("setting-effort-dots");
const settingEffortTicks = byId("setting-effort-ticks");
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
let currentEfforts = [];

let activeSettings = {
  language: "en",
  provider: "claude",
  enabled: false,
  model: "claude-sonnet-5-5",
  effort: "medium",
  maxRounds: 4,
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
  const currentModel = reviewModelSelect.value || activeSettings.model;
  const currentEffort = reviewEffortSelect.value || activeSettings.effort;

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
  byId("lbl-default-model").textContent = t(l, "defaultModel");
  refreshModelsBtn.setAttribute("aria-label", t(l, "refreshModels"));
  refreshModelsBtn.title = t(l, "refreshModels");
  byId("lbl-setting-effort").textContent = t(l, "thinking");
  byId("lbl-rounds").textContent = t(l, "maxRounds");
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

function renderSettings(next) {
  if (!next || typeof next !== "object") return;
  const catalog = normalizeCatalog(next.catalog ?? activeSettings.catalog);
  const merged = { ...activeSettings, ...next, catalog };
  const resolved = resolveSelection(catalog, {
    provider: merged.provider,
    model: merged.model,
    effort: merged.effort,
  });
  activeSettings = {
    ...merged,
    language: normalizeLanguage(merged.language),
    provider: resolved.provider,
    model: resolved.modelKey,
    effort: resolved.effortKey,
  };

  const l = lang();
  applyTranslations();

  settingEnabled.setAttribute("aria-checked", String(Boolean(activeSettings.enabled)));

  const langIdx = activeSettings.language === "zh-CN" ? 1 : 0;
  settingLangSeg.style.setProperty("--seg-index", String(langIdx));
  const langInput = settingLangSeg.querySelector(`input[value="${activeSettings.language}"]`);
  if (langInput) langInput.checked = true;

  const provIdx = activeSettings.provider === "gemini" ? 1 : 0;
  settingProviderSeg.style.setProperty("--seg-index", String(provIdx));
  const provInput = settingProviderSeg.querySelector(`input[value="${activeSettings.provider}"]`);
  if (provInput) provInput.checked = true;

  // Dynamic model selector for active provider
  const models = catalog[activeSettings.provider];
  const modelIdx = Math.max(0, models.findIndex((m) => m.key === activeSettings.model));
  settingModelSeg.dataset.wrap = String(models.length > 3 || models.length === 1);
  settingModelSeg.style.setProperty("--seg-count", String(Math.max(1, models.length)));
  settingModelSeg.style.setProperty("--seg-index", String(modelIdx));

  const pill = document.createElement("span");
  pill.className = "seg-pill";
  pill.setAttribute("aria-hidden", "true");
  settingModelSeg.replaceChildren(
    pill,
    ...models.map((m) => {
      const label = document.createElement("label");
      label.className = "seg-item";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "setting-model";
      input.value = m.key;
      input.checked = m.key === activeSettings.model;
      const span = document.createElement("span");
      span.textContent = m.label;
      label.append(input, span);
      return label;
    }),
  );

  // Dynamic effort slider for selected model
  currentEfforts = resolved.model.efforts;
  settingEffortCard.hidden = currentEfforts.length <= 1;
  const effortIdx = Math.max(0, currentEfforts.findIndex((e) => e.key === activeSettings.effort));
  const effortKey = currentEfforts[effortIdx]?.key ?? "medium";
  const efLabel = effortLabel(l, effortKey);

  settingEffort.min = "0";
  settingEffort.max = String(Math.max(1, currentEfforts.length - 1));
  settingEffort.value = String(effortIdx);
  settingEffort.setAttribute("aria-valuetext", efLabel);
  settingEffortCard.dataset.effort = effortKey;
  settingEffortBadge.textContent = efLabel;
  const pct = currentEfforts.length > 1 ? (effortIdx / (currentEfforts.length - 1)) * 100 : 100;
  settingEffort.parentElement.style.setProperty("--progress", `${pct}%`);

  settingEffortDots.replaceChildren(...currentEfforts.map((_, idx) => {
    const dot = document.createElement("i");
    dot.dataset.active = String(idx <= effortIdx);
    return dot;
  }));

  settingEffortTicks.replaceChildren(...currentEfforts.map((ef, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tick";
    btn.dataset.active = String(idx === effortIdx);
    btn.textContent = effortLabel(l, ef.key);
    btn.addEventListener("click", () => saveSettingsPatch({ effort: ef.key }));
    return btn;
  }));

  // Max rounds
  const rounds = Math.max(1, Math.min(8, Number(activeSettings.maxRounds) || 4));
  const roundsLabel = t(l, rounds === 1 ? "roundSingular" : "roundsValue", { n: rounds });
  settingRounds.value = String(rounds);
  settingRounds.setAttribute("aria-valuetext", roundsLabel);
  settingRoundsBadge.textContent = roundsLabel;
  roundsWrap.style.setProperty("--progress", `${((rounds - 1) / 7) * 100}%`);
  roundSteps.forEach((btn) => { btn.dataset.active = String(Number(btn.dataset.round) === rounds); });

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
    const catalog = normalizeCatalog(activeSettings.catalog);
    const defaultModel = catalog[val][0]?.key;
    saveSettingsPatch({ provider: val, model: defaultModel });
  }
});

settingModelSeg.addEventListener("change", (event) => {
  const val = event.target?.value;
  if (val) saveSettingsPatch({ model: val });
});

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

settingEffort.addEventListener("input", () => {
  const ef = currentEfforts[Number(settingEffort.value)];
  if (ef) renderSettings({ effort: ef.key });
});
settingEffort.addEventListener("change", () => {
  const ef = currentEfforts[Number(settingEffort.value)];
  if (ef) saveSettingsPatch({ effort: ef.key });
});

settingRounds.addEventListener("input", () => {
  renderSettings({ maxRounds: Number(settingRounds.value) });
});
settingRounds.addEventListener("change", () => {
  saveSettingsPatch({ maxRounds: Number(settingRounds.value) });
});

for (const btn of roundSteps) {
  btn.addEventListener("click", () => {
    const val = Number(btn.dataset.round);
    if (val >= 1 && val <= 8) saveSettingsPatch({ maxRounds: val });
  });
}

clearHistoryBtn.addEventListener("click", () => {
  saveSettingsPatch({ focusHistory: [] });
});

reviewModelSelect.addEventListener("change", () => syncSingleReviewEfforts());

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
  byId("result-model").textContent = reviewModel(result.model, result.effort, activeSettings.catalog).label;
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
  const text = buildDispatchMessage({
    requestId: id,
    effort: reviewEffortSelect.value,
    model: reviewModelSelect.value,
    route: byId("route").value,
    focus: reviewFocusEl.value.trim(),
    catalog: activeSettings.catalog,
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
