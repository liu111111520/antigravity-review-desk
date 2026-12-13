import { effortLabel, normalizeLanguage, providerName, t } from "../i18n.mjs";
import { applyProviderIcon, providerIconSvg } from "../icons.mjs";
import { DEFAULT_CATALOG, normalizeCatalog, PROVIDERS, resolveSelection } from "../models.mjs";
import { isClaudeQuotaExhausted, normalizeQuota } from "../quota.mjs";
import { maxFocusLength, normalizeMaxRounds } from "./auto-review.mjs";
import css from "./widget.css";

const conversations = '[data-testid="conversation-view"]';
const excluded = '[data-side-panel-composer], [data-testid="side-question-tab-content"], [data-testid="subagent-tab-composer"], [data-testid="voice-dock-composer"]';
const life = new AbortController();
const options = { signal: life.signal };

function composer() {
  let fallback;
  for (const left of document.querySelectorAll(".agy-composer-footer > div:first-child")) {
    if (left.closest(excluded) || !left.checkVisibility({ visibilityProperty: true })) continue;
    const bounds = left.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= innerHeight || bounds.right <= 0 || bounds.left >= innerWidth) continue;
    const view = left.closest(conversations);
    if (!view && !left.closest('[data-testid="agent-input-box"]')?.closest("[data-media-drop-scope]")) continue;
    const footer = left.parentElement;
    const after = [...footer.children].find((child) => child !== left && child !== host && child.tagName === "DIV");
    if (!after) continue;
    const pane = left.closest("[data-pane-id]");
    const match = { footer, after, view, chat: view?.getAttribute("data-cascade-id") };
    if (view && pane && !pane.hasAttribute("data-pane-unfocused")) return match;
    if (view || !fallback) fallback = match;
  }
  return fallback;
}

function parseRgb(color) {
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/i.exec(color ?? "");
  if (!match) return null;
  const alpha = match[4] == null ? 1 : Number(match[4]);
  if (!Number.isFinite(alpha) || alpha <= 0.05) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function detectLightTheme(anchor) {
  const candidates = [
    anchor?.closest('[data-testid="agent-input-box"]'),
    anchor,
    document.body,
    document.documentElement,
  ].filter(Boolean);
  for (const el of candidates) {
    const rgb = parseRgb(getComputedStyle(el).backgroundColor);
    if (rgb) {
      const luminance = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      return luminance >= 128;
    }
  }
  return matchMedia("(prefers-color-scheme: light)").matches;
}

globalThis.__reviewDeskFooter?.dispose();
const host = document.createElement("span");
host.setAttribute("data-review-desk-footer", "");
host.setAttribute("data-enabled", "false");
host.setAttribute("data-provider", "claude");
const shadow = host.attachShadow({ mode: "closed" });
shadow.innerHTML = `
  <div class="capsule">
    <button class="trigger" type="button" aria-label="Claude Review" aria-haspopup="dialog"
            aria-expanded="false" popovertarget="review-picker" title="Claude Review">
      <span class="spark" aria-hidden="true">${providerIconSvg("claude")}</span>
      <span class="label">Claude Review</span>
      <span class="preset-tag" aria-hidden="true"></span>
    </button>
    <button class="quick-switch" type="button" role="switch" aria-checked="false"
            aria-label="Auto Review" title="Auto Review">
      <span class="switch-knob" aria-hidden="true"></span>
    </button>
  </div>
  <section class="sheet" id="review-picker" popover="auto" role="dialog" aria-labelledby="title">
    <header>
      <div class="title-group">
        <button class="brand-mark" type="button" aria-label="Review Desk">${providerIconSvg("claude")}</button>
        <h2 id="title">Claude Review</h2>
      </div>
      <div class="help">
        <button class="help-button" type="button" aria-label="Help" aria-describedby="usage">?</button>
        <div class="tooltip" id="usage" role="tooltip"></div>
      </div>
    </header>
    <form>
      <div class="switch-card">
        <span class="switch-title" id="switch-title">Auto Review</span>
        <button class="master-switch" type="button" role="switch" aria-checked="false" aria-label="Auto Review">
          <span class="switch-knob" aria-hidden="true"></span>
        </button>
      </div>
      <div class="controls">
        <fieldset class="models" aria-label="Model">
          <div class="section-header">
            <div class="section-label" id="model-label">Model</div>
            <span class="provider-badge" hidden></span>
          </div>
          <div class="provider-tabs" role="radiogroup" aria-label="Reviewer" style="--count: 3; --active-index: 0">
            <label class="provider-tab" data-brand="claude">
              <input type="radio" name="provider" value="claude" checked>
              <span>${providerIconSvg("claude")}<em>Claude</em></span>
            </label>
            <label class="provider-tab" data-brand="gemini">
              <input type="radio" name="provider" value="gemini">
              <span>${providerIconSvg("gemini")}<em>Gemini</em></span>
            </label>
            <label class="provider-tab" data-brand="codex">
              <input type="radio" name="provider" value="codex">
              <span>${providerIconSvg("codex")}<em>GPT</em></span>
            </label>
            <span class="provider-indicator" aria-hidden="true"></span>
          </div>
          <div class="choices model-choices" style="--count: 2; --active-index: 0"></div>
        </fieldset>
        <div class="effort" data-effort="medium">
          <div class="effort-heading">
            <label id="effort-label" for="effort">Thinking</label>
            <output for="effort" class="effort-badge">Med</output>
          </div>
          <div class="slider">
            <div class="track" aria-hidden="true">
              <div class="track-fill"></div>
              <div class="track-dots"></div>
            </div>
            <input id="effort" type="range" min="0" max="2" step="1" value="1" aria-valuetext="Med">
          </div>
          <div class="ticks" role="group" aria-label="Thinking"></div>
        </div>
        <div class="focus-field">
          <div class="focus-header">
            <span id="focus-label">Focus</span>
            <span class="focus-tools">
              <span class="char-count" hidden>0/${maxFocusLength}</span>
              <button class="clear-focus" type="button" hidden>Clear</button>
            </span>
          </div>
          <div class="chips" role="group" aria-label="Saved Focus" hidden></div>
          <iframe title="Focus" class="focus-editor"></iframe>
        </div>
      </div>
      <p class="toast-line" role="status" aria-live="polite" hidden></p>
    </form>
  </section>`;

const styles = new CSSStyleSheet();
styles.replaceSync(css);
shadow.adoptedStyleSheets = [styles];

const trigger = shadow.querySelector(".trigger");
const sparkEl = shadow.querySelector(".spark");
const triggerLabel = shadow.querySelector(".label");
const presetTag = shadow.querySelector(".preset-tag");
const quickSwitch = shadow.querySelector(".quick-switch");
const masterSwitch = shadow.querySelector(".master-switch");
const brandMark = shadow.querySelector(".brand-mark");
const titleEl = shadow.querySelector("#title");
const switchTitleEl = shadow.querySelector("#switch-title");
const modelLabelEl = shadow.querySelector("#model-label");
const effortLabelEl = shadow.querySelector("#effort-label");
const focusLabelEl = shadow.querySelector("#focus-label");
const sheet = shadow.querySelector(".sheet");
const form = shadow.querySelector("form");
const providerTabsEl = shadow.querySelector(".provider-tabs");
const providerInputs = [...providerTabsEl.querySelectorAll('input[name="provider"]')];
const providerBadgeEl = shadow.querySelector(".provider-badge");
const choicesEl = shadow.querySelector(".model-choices");
const effortContainer = shadow.querySelector(".effort");
const slider = shadow.querySelector('input[type="range"]');
const effortOutput = shadow.querySelector(".effort-badge");
const trackDotsEl = shadow.querySelector(".track-dots");
const ticksEl = shadow.querySelector(".ticks");
const help = shadow.querySelector(".help-button");
const usageEl = shadow.querySelector("#usage");
const focusFrame = shadow.querySelector(".focus-editor");
const charCountEl = shadow.querySelector(".char-count");
const clearFocusBtn = shadow.querySelector(".clear-focus");
const chipsEl = shadow.querySelector(".chips");
const toastLine = shadow.querySelector(".toast-line");

let current;
let frame;
let resize;
let focusInput;
let focusFrameStyle;
let focusDebounce;
let easterTimer;
let mottoIndex = 0;
let clickTimes = [];
let lgtmHinted = false;
let lastSeen = performance.now();
let currentEfforts = [];
let lastModelSignature = "";

const state = {
  language: "en",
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
  maxRounds: "auto",
  focusHistory: [],
  catalog: DEFAULT_CATALOG,
};

function syncHostTheme(anchor) {
  const isLight = detectLightTheme(anchor);
  const nextTheme = isLight ? "light" : "dark";
  if (host.dataset.theme !== nextTheme) host.dataset.theme = nextTheme;
  const bodyFont = getComputedStyle(document.body).fontFamily;
  if (bodyFont) host.style.setProperty("--host-font", bodyFont);
  if (focusFrameStyle && focusInput?.ownerDocument) {
    focusInput.ownerDocument.documentElement.dataset.theme = nextTheme;
    if (bodyFont) focusInput.ownerDocument.documentElement.style.setProperty("--host-font", bodyFont);
  }
}

function showEasterMessage(msg) {
  clearTimeout(easterTimer);
  toastLine.hidden = false;
  toastLine.textContent = msg;
  easterTimer = setTimeout(() => {
    toastLine.hidden = true;
    toastLine.textContent = "";
  }, 3500);
}

function renderFocusChips() {
  const list = Array.isArray(state.focusHistory) ? state.focusHistory : [];
  if (list.length === 0) {
    chipsEl.hidden = true;
    chipsEl.replaceChildren();
    return;
  }
  const text = focusInput ? focusInput.value : state.focus;
  chipsEl.hidden = false;
  chipsEl.replaceChildren(...list.map((tag) => {
    const wrap = document.createElement("span");
    wrap.className = "chip-wrap";
    wrap.dataset.selected = String(text.includes(tag));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip-btn";
    btn.textContent = tag;
    btn.addEventListener("click", () => {
      prepareFocus();
      if (!focusInput) return;
      const raw = focusInput.value.trim();
      const parts = raw ? raw.split(/[、,，\n]+/).map((s) => s.trim()).filter(Boolean) : [];
      const idx = parts.indexOf(tag);
      if (idx >= 0) parts.splice(idx, 1);
      else parts.push(tag);
      focusInput.value = parts.join("、").slice(0, maxFocusLength);
      updateFocusUI();
      flushFocus(true);
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "chip-del";
    del.setAttribute("aria-label", `Remove ${tag}`);
    del.textContent = "×";
    del.addEventListener("click", (event) => {
      event.stopPropagation();
      pushSync({ focusHistory: list.filter((item) => item !== tag) });
    });

    wrap.append(btn, del);
    return wrap;
  }));
}

function updateFocusUI() {
  const text = focusInput ? focusInput.value : state.focus;
  const len = text.length;
  charCountEl.hidden = len === 0;
  clearFocusBtn.hidden = len === 0;
  charCountEl.textContent = `${len}/${maxFocusLength}`;
  renderFocusChips();
  if (focusInput) {
    focusInput.style.height = "auto";
    const nextHeight = Math.max(44, Math.min(116, focusInput.scrollHeight + 2));
    focusInput.style.height = `${nextHeight}px`;
    focusFrame.style.height = `${nextHeight}px`;
  }
}

function renderState({ skipFocusValue = false } = {}) {
  const catalog = normalizeCatalog(state.catalog);
  const resolved = resolveSelection(catalog, {
    provider: state.provider,
    model: state.model,
    effort: state.effort,
  });
  state.provider = resolved.provider;
  state.model = resolved.modelKey;
  state.effort = resolved.effortKey;
  state.providerDefaults[state.provider] = {
    model: state.model,
    effort: state.effort,
  };

  const l = normalizeLanguage(state.language);
  const brand = providerName(state.provider);
  const enabledStr = String(state.enabled);

  host.setAttribute("data-enabled", enabledStr);
  host.setAttribute("data-provider", state.provider);
  applyProviderIcon(sparkEl, state.provider);
  applyProviderIcon(brandMark, state.provider);
  quickSwitch.setAttribute("aria-checked", enabledStr);
  quickSwitch.setAttribute("aria-label", t(l, "autoReview"));
  quickSwitch.title = t(l, "autoReview");
  masterSwitch.setAttribute("aria-checked", enabledStr);
  masterSwitch.setAttribute("aria-label", t(l, "autoReview"));

  const baseTitle = t(l, "triggerTitle", { provider: brand });
  triggerLabel.textContent = baseTitle;
  titleEl.textContent = baseTitle;
  trigger.setAttribute("aria-label", baseTitle);
  switchTitleEl.textContent = t(l, "autoReview");
  modelLabelEl.textContent = t(l, "defaultModel");
  effortLabelEl.textContent = t(l, "thinking");
  focusLabelEl.textContent = t(l, "focusLabel");
  clearFocusBtn.textContent = t(l, "clear");
  const quotaStatus = state.provider === "claude" && state.fallbackToGeminiOnQuota
    ? isClaudeQuotaExhausted(state.quota)
    : { exhausted: false, reason: null };
  let gemFallback = null;
  let reasonText = "";
  let fallbackHint = "";
  if (quotaStatus.exhausted) {
    gemFallback = resolveSelection(catalog, {
      provider: "gemini",
      model: state.providerDefaults?.gemini?.model,
      effort: state.providerDefaults?.gemini?.effort,
    });
    reasonText = quotaStatus.reason === "5h"
      ? t(l, "reason5h")
      : quotaStatus.reason === "weekly"
        ? t(l, "reasonWeekly")
        : t(l, "reasonBoth");
    fallbackHint = t(l, "footerFallbackHint", {
      reason: reasonText,
      model: gemFallback.label,
      effort: effortLabel(l, gemFallback.effortKey),
    });
    usageEl.textContent = fallbackHint;
  } else {
    usageEl.textContent = state.maxRounds === "auto"
      ? t(l, "tooltipAuto", { provider: brand })
      : t(l, "tooltip", { provider: brand, n: state.maxRounds });
  }
  if (focusInput) focusInput.placeholder = t(l, "focusPlaceholder");

  // 3-provider quick switcher + dynamic status badge
  const providerIdx = Math.max(0, PROVIDERS.indexOf(state.provider));
  providerTabsEl.setAttribute("aria-label", t(l, "reviewerProvider"));
  providerTabsEl.style.setProperty("--active-index", String(providerIdx));
  for (const input of providerInputs) {
    input.checked = input.value === state.provider;
  }
  if (quotaStatus.exhausted && gemFallback) {
    providerBadgeEl.hidden = false;
    providerBadgeEl.dataset.kind = "fallback";
    providerBadgeEl.textContent = t(l, "quotaExhaustedPill", { reason: reasonText });
  } else if (state.provider === "codex") {
    providerBadgeEl.hidden = false;
    providerBadgeEl.dataset.kind = "external";
    providerBadgeEl.textContent = t(l, "badgeExternal");
  } else {
    providerBadgeEl.hidden = true;
    providerBadgeEl.textContent = "";
    delete providerBadgeEl.dataset.kind;
  }

  // Dynamic model selector for active provider
  const models = catalog[state.provider];
  const modelIdx = Math.max(0, models.findIndex((m) => m.key === state.model));
  choicesEl.dataset.wrap = String(models.length > 3 || models.length === 1);
  choicesEl.style.setProperty("--count", String(Math.max(1, models.length)));
  choicesEl.style.setProperty("--active-index", String(modelIdx));

  const modelSig = models.map((m) => `${m.key}:${m.label}`).join("|");
  if (modelSig !== lastModelSignature) {
    const pill = document.createElement("span");
    pill.className = "choice-pill";
    pill.setAttribute("aria-hidden", "true");
    choicesEl.replaceChildren(
      pill,
      ...models.map((m) => {
        const label = document.createElement("label");
        label.className = "choice";
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "model";
        input.value = m.key;
        input.checked = m.key === state.model;
        const span = document.createElement("span");
        span.textContent = m.label;
        label.append(input, span);
        return label;
      }),
    );
    lastModelSignature = modelSig;
  } else {
    for (const input of choicesEl.querySelectorAll('input[name="model"]')) {
      input.checked = input.value === state.model;
    }
  }

  // Dynamic thinking effort slider
  currentEfforts = resolved.model.efforts;
  effortContainer.hidden = currentEfforts.length <= 1;
  const effortIdx = Math.max(0, currentEfforts.findIndex((e) => e.key === state.effort));
  const effortKey = currentEfforts[effortIdx]?.key ?? "medium";
  const efText = effortLabel(l, effortKey);
  const topEffort = effortKey === "ultra" || effortKey === "max" || effortKey === "xhigh";
  const topModel = /opus|neon|hydrogen|sol|astra/i.test(state.model);
  const overdrive = topEffort && topModel;
  host.toggleAttribute("data-overdrive", overdrive);

  slider.min = "0";
  slider.max = String(Math.max(1, currentEfforts.length - 1));
  slider.value = String(effortIdx);
  slider.setAttribute("aria-valuetext", efText);
  effortContainer.dataset.effort = effortKey;
  effortOutput.textContent = overdrive ? `${efText}${t(l, "overdriveSuffix")}` : efText;

  const pct = currentEfforts.length > 1 ? (effortIdx / (currentEfforts.length - 1)) * 100 : 100;
  slider.parentElement.style.setProperty("--progress", `${pct}%`);

  trackDotsEl.replaceChildren(...currentEfforts.map((_, idx) => {
    const dot = document.createElement("i");
    dot.dataset.active = String(idx <= effortIdx);
    return dot;
  }));

  ticksEl.dataset.dense = String(currentEfforts.length >= 5);
  ticksEl.replaceChildren(...currentEfforts.map((ef, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tick-btn";
    btn.dataset.active = String(idx === effortIdx);
    btn.textContent = effortLabel(l, ef.key);
    btn.addEventListener("click", () => {
      popEffortBadge();
      pushSync({ effort: ef.key });
    });
    return btn;
  }));

  if (quotaStatus.exhausted && gemFallback) {
    presetTag.textContent = `→ ${gemFallback.label} · ${effortLabel(l, gemFallback.effortKey)}`;
    trigger.title = fallbackHint;
  } else {
    presetTag.textContent = `${resolved.label} · ${efText}`;
    trigger.title = state.enabled
      ? t(l, "triggerWithPreset", { provider: brand, model: resolved.label, effort: efText })
      : baseTitle;
  }

  if (!skipFocusValue && focusInput && focusInput.value !== state.focus) {
    focusInput.value = state.focus;
  }
  updateFocusUI();
  if (sheet.matches(":popover-open")) position();
}

function pushSync(patch, { recordFocus = false, pureProviderSwitch = false } = {}) {
  Object.assign(state, patch);
  renderState({ skipFocusValue: true });
  try {
    const payload = {
      provider: state.provider,
      enabled: state.enabled,
      focus: state.focus,
    };
    if (!pureProviderSwitch) {
      payload.model = state.model;
      payload.effort = state.effort;
    }
    if (Object.hasOwn(patch, "focusHistory")) payload.focusHistory = state.focusHistory;
    if (recordFocus) payload._recordFocus = true;
    globalThis.reviewDeskSync?.(JSON.stringify(payload));
  } catch {
    // Ignore sync bridge errors when host is detaching.
  }
}

function switchProvider(nextProvider) {
  if (!PROVIDERS.includes(nextProvider) || nextProvider === state.provider) return;
  state.providerDefaults[state.provider] = { model: state.model, effort: state.effort };
  const nextResolved = resolveSelection(normalizeCatalog(state.catalog), {
    provider: nextProvider,
    model: state.providerDefaults?.[nextProvider]?.model,
    effort: state.providerDefaults?.[nextProvider]?.effort,
  });
  pushSync(
    { provider: nextProvider, model: nextResolved.modelKey, effort: nextResolved.effortKey },
    { pureProviderSwitch: true },
  );
}

function flushFocus(recordFocus = true) {
  clearTimeout(focusDebounce);
  focusDebounce = undefined;
  if (!focusInput) return;
  const trimmed = focusInput.value.replace(/\r\n?/g, "\n").trim().slice(0, maxFocusLength);
  if (trimmed !== state.focus || (recordFocus && trimmed)) {
    pushSync({ focus: trimmed }, { recordFocus });
  }
}

function checkFocusEasterEgg(val) {
  if (/\b(lgtm)\b|求放过|100分/i.test(val)) {
    if (!lgtmHinted) {
      lgtmHinted = true;
      showEasterMessage(t(state.language, "lgtmEgg"));
    }
  } else {
    lgtmHinted = false;
  }
}

function prepareFocus() {
  const doc = focusFrame.contentDocument;
  if (!doc?.body || focusInput?.ownerDocument === doc) return;
  doc.documentElement.dataset.theme = host.dataset.theme || "dark";
  focusInput = doc.createElement("textarea");
  focusInput.setAttribute("aria-label", t(state.language, "focusLabel"));
  focusInput.maxLength = maxFocusLength;
  focusInput.placeholder = t(state.language, "focusPlaceholder");
  focusInput.value = state.focus;

  focusFrameStyle = new focusFrame.contentWindow.CSSStyleSheet();
  focusFrameStyle.replaceSync(`
    :root {
      color-scheme: dark;
      --host-font: "Segoe UI", "Microsoft YaHei UI", "PingFang SC", sans-serif;
      --bg: rgba(255, 255, 255, 0.045);
      --bg-focus: rgba(255, 255, 255, 0.07);
      --border: rgba(255, 255, 255, 0.13);
      --border-focus: #8ab4f8;
      --ring: rgba(138, 180, 248, 0.25);
      --ink: #eceef4;
      --muted: #8f98aa;
    }
    :root[data-theme="light"] {
      color-scheme: light;
      --bg: rgba(22, 26, 38, 0.035);
      --bg-focus: rgba(255, 255, 255, 0.92);
      --border: rgba(22, 26, 38, 0.14);
      --border-focus: #1a73e8;
      --ring: rgba(26, 115, 232, 0.2);
      --ink: #1f232e;
      --muted: #666e80;
    }
    html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: transparent; }
    textarea {
      box-sizing: border-box;
      display: block;
      width: 100%;
      min-height: 44px;
      max-height: 116px;
      resize: none;
      padding: 7px 9px;
      border: 1px solid var(--border);
      border-radius: 9px;
      background: var(--bg);
      color: var(--ink);
      font: 12.5px/1.45 var(--host-font);
      transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease;
    }
    textarea::placeholder { color: var(--muted); }
    textarea:focus {
      outline: none;
      background: var(--bg-focus);
      border-color: var(--border-focus);
      box-shadow: 0 0 0 2px var(--ring);
    }
    textarea::-webkit-scrollbar { width: 5px; }
    textarea::-webkit-scrollbar-thumb { background: var(--border); border-radius: 999px; }
  `);
  doc.adoptedStyleSheets = [focusFrameStyle];
  doc.body.replaceChildren(focusInput);

  // Keeping text input in an isolated document avoids Antigravity desktop's global paste interception.
  focusInput.addEventListener("input", () => {
    updateFocusUI();
    checkFocusEasterEgg(focusInput.value);
    clearTimeout(focusDebounce);
    focusDebounce = setTimeout(() => flushFocus(false), 220);
  }, options);
  focusInput.addEventListener("blur", () => flushFocus(true), options);
  doc.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sheet.matches(":popover-open")) {
      event.preventDefault();
      flushFocus(true);
      sheet.hidePopover();
      trigger.focus({ preventScroll: true });
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && sheet.matches(":popover-open")) {
      event.preventDefault();
      flushFocus(true);
      sheet.hidePopover();
      trigger.focus({ preventScroll: true });
    }
  }, options);

  updateFocusUI();
}

function position() {
  if (!sheet.matches(":popover-open")) return;
  const anchor = trigger.getBoundingClientRect();
  const width = sheet.offsetWidth;
  const height = sheet.offsetHeight;
  const above = anchor.top - height - 11;
  const below = Math.min(innerHeight - height - 12, anchor.bottom + 11);
  sheet.style.left = `${Math.max(12, Math.min(innerWidth - width - 12, anchor.right - width))}px`;
  sheet.style.top = `${Math.max(12, above >= 12 ? above : below)}px`;
  sheet.style.setProperty("--enter-y", above >= 12 ? "8px" : "-8px");
}

function sync() {
  const next = composer();
  if (!next) {
    if (sheet.matches(":popover-open")) sheet.hidePopover();
    host.remove();
    resize.disconnect();
    current = undefined;
    return;
  }
  const relocated = host.parentNode !== next.footer || host.nextElementSibling !== next.after;
  const switched = current?.view !== next.view || current?.chat !== next.chat;
  if (relocated || switched) {
    if (sheet.matches(":popover-open")) sheet.hidePopover();
    if (relocated) {
      next.footer.insertBefore(host, next.after);
      resize.disconnect();
      resize.observe(next.footer);
      resize.observe(next.after);
      resize.observe(sheet);
    }
  }
  current = next;
  syncHostTheme(next.footer);

  const left = next.footer.firstElementChild;
  const controls = left.querySelectorAll('button, [role="button"], #agy-capsule-host');
  const contentEnd = Math.max(left.getBoundingClientRect().left, ...Array.from(controls, (control) => (
    control.checkVisibility({ visibilityProperty: true }) ? control.getBoundingClientRect().right : 0
  )));
  const available = next.after.getBoundingClientRect().left - contentEnd;
  const density = available < 72
    ? "minimal"
    : available < 128
      ? "compact"
      : available < 188
        ? "medium"
        : "full";
  host.setAttribute("data-density", density);
  position();
}

function schedule() {
  if (frame != null) return;
  frame = requestAnimationFrame(() => {
    frame = undefined;
    sync();
  });
}

function popEffortBadge() {
  effortOutput.classList.remove("pop");
  void effortOutput.offsetWidth;
  effortOutput.classList.add("pop");
  setTimeout(() => effortOutput.classList.remove("pop"), 220);
}

function toggleEnabled(event) {
  event.preventDefault();
  event.stopPropagation();
  pushSync({ enabled: !state.enabled });
}

quickSwitch.addEventListener("click", toggleEnabled, options);
masterSwitch.addEventListener("click", toggleEnabled, options);

form.addEventListener("change", (event) => {
  const target = event.target;
  if (target?.name === "provider" && PROVIDERS.includes(target.value)) {
    switchProvider(target.value);
  } else if (target?.name === "model" && target.value) {
    pushSync({ model: target.value });
  }
}, options);

slider.addEventListener("input", () => {
  const ef = currentEfforts[Number(slider.value)];
  if (ef) {
    popEffortBadge();
    pushSync({ effort: ef.key });
  }
}, options);

clearFocusBtn.addEventListener("click", () => {
  prepareFocus();
  if (!focusInput) return;
  focusInput.value = "";
  lgtmHinted = false;
  updateFocusUI();
  flushFocus(false);
  focusInput.focus();
}, options);

brandMark.addEventListener("click", () => {
  const now = performance.now();
  clickTimes = clickTimes.filter((t) => now - t < 1800);
  clickTimes.push(now);
  if (clickTimes.length >= 5) {
    clickTimes = [];
    brandMark.classList.remove("burst");
    void brandMark.offsetWidth;
    brandMark.classList.add("burst");
    const keys = ["motto1", "motto2", "motto3"];
    const key = keys[mottoIndex % keys.length];
    mottoIndex += 1;
    showEasterMessage(t(state.language, key));
  }
}, options);

sheet.addEventListener("toggle", () => {
  const open = sheet.matches(":popover-open");
  trigger.setAttribute("aria-expanded", String(open));
  if (open) {
    prepareFocus();
    syncHostTheme(current?.footer);
    position();
    masterSwitch.focus({ preventScroll: true });
  } else {
    flushFocus(true);
  }
}, options);

sheet.addEventListener("keydown", (event) => event.stopPropagation(), options);
addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !sheet.matches(":popover-open")) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  flushFocus(true);
  sheet.hidePopover();
  trigger.focus({ preventScroll: true });
}, { ...options, capture: true });

focusFrame.addEventListener("load", prepareFocus, options);
help.addEventListener("click", () => help.focus(), options);

resize = new ResizeObserver(schedule);
const mutations = new MutationObserver(schedule);
mutations.observe(document.documentElement, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["data-cascade-id", "data-pane-unfocused", "class", "data-theme"],
});
addEventListener("resize", schedule, options);
addEventListener("popstate", schedule, options);
addEventListener("scroll", position, { ...options, capture: true, passive: true });
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => syncHostTheme(current?.footer), options);

const health = setInterval(() => {
  if (performance.now() - lastSeen > 17_000) globalThis.__reviewDeskFooter?.dispose();
}, 3500);

globalThis.__reviewDeskFooter = {
  heartbeat() {
    lastSeen = performance.now();
    return true;
  },
  applyState(next) {
    if (!next || typeof next !== "object") return;
    if (next.catalog && typeof next.catalog === "object") state.catalog = normalizeCatalog(next.catalog);
    if (next.language === "en" || next.language === "zh-CN") state.language = next.language;
    if (PROVIDERS.includes(next.provider)) state.provider = next.provider;
    if (typeof next.enabled === "boolean") state.enabled = next.enabled;
    if (typeof next.model === "string" && next.model.trim()) state.model = next.model;
    if (typeof next.effort === "string" && next.effort.trim()) state.effort = next.effort;
    if (next.providerDefaults && typeof next.providerDefaults === "object") {
      state.providerDefaults = Object.fromEntries(
        PROVIDERS.map((prov) => [prov, { ...state.providerDefaults[prov], ...(next.providerDefaults?.[prov] || {}) }]),
      );
    }
    if (typeof next.fallbackToGeminiOnQuota === "boolean") state.fallbackToGeminiOnQuota = next.fallbackToGeminiOnQuota;
    if (Object.hasOwn(next, "quota")) state.quota = normalizeQuota(next.quota);
    if (next.maxRounds !== undefined) state.maxRounds = normalizeMaxRounds(next.maxRounds);
    if (Array.isArray(next.focusHistory)) state.focusHistory = next.focusHistory;
    const isTypingFocus = Boolean(focusInput && focusInput.ownerDocument?.activeElement === focusInput);
    if (typeof next.focus === "string" && !isTypingFocus && focusDebounce == null) {
      state.focus = next.focus.slice(0, maxFocusLength);
    }
    renderState({ skipFocusValue: isTypingFocus || focusDebounce != null });
  },
  dispose() {
    life.abort();
    mutations.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(focusDebounce);
    clearTimeout(easterTimer);
    clearInterval(health);
    host.remove();
    delete globalThis.__reviewDeskFooter;
  },
};

renderState();
sync();
