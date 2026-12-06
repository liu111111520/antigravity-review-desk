import { EFFORT_ORDER } from "./models.mjs";

export const DEFAULT_LANGUAGE = "en";
export const LANGUAGES = ["en", "zh-CN"];

export function normalizeLanguage(value) {
  return value === "zh-CN" ? "zh-CN" : DEFAULT_LANGUAGE;
}

const EFFORT_LABELS = {
  en: {
    off: "Off",
    minimal: "Min",
    low: "Low",
    medium: "Med",
    high: "High",
    xhigh: "XHigh",
    max: "Max",
    ultra: "Ultra",
    default: "Default",
  },
  "zh-CN": {
    off: "关",
    minimal: "极低",
    low: "低",
    medium: "中",
    high: "高",
    xhigh: "超高",
    max: "最高",
    ultra: "极致",
    default: "默认",
  },
};

export function effortLabel(lang, effortKey) {
  const l = normalizeLanguage(lang);
  const key = EFFORT_ORDER.includes(effortKey) ? effortKey : "medium";
  return EFFORT_LABELS[l][key] || key;
}

export function providerName(provider) {
  if (provider === "gemini") return "Gemini";
  if (provider === "codex") return "GPT";
  return "Claude";
}

const MESSAGES = {
  en: {
    appTitle: "Review Desk",
    connected: "Connected",
    disconnected: "Disconnected",
    saved: "Saved",
    refreshed: "Models updated",
    tabSettings: "Settings",
    tabReview: "Single Review",
    language: "Language",
    autoReview: "Auto Review",
    reviewerProvider: "Reviewer",
    quotaFallback: "Auto-fallback to Gemini",
    claudeDefaultTitle: "Claude Default",
    geminiDefaultTitle: "Gemini Default",
    codexDefaultTitle: "Codex · GPT Default",
    badgeActive: "Active",
    badgeFallback: "Fallback",
    badgeExternal: "Codex CLI",
    quotaExhaustedPill: "Claude {reason} 0% → Gemini",
    footerFallbackHint: "Claude {reason} quota exhausted → {model} · {effort}",
    reason5h: "5h",
    reasonWeekly: "weekly",
    reasonBoth: "5h & weekly",
    fallbackSuffix: " (Quota fallback)",
    defaultModel: "Model",
    refreshModels: "Refresh models",
    refreshFailed: "Could not refresh models.",
    thinking: "Thinking",
    maxRounds: "Max Rounds",
    roundsAuto: "Auto",
    roundsAutoBadge: "Auto · Leader decides",
    roundsValue: "{n} rounds",
    roundSingular: "{n} round",
    savedFocus: "Saved Focus",
    clear: "Clear",
    noSavedFocus: "No saved phrases",
    saveFailed: "Save failed.",
    loadFailed: "Load failed.",
    openInAntigravity: "Open inside Antigravity.",
    sidebarHint: "Use a chat side pane for single reviews.",
    modelLabel: "Model",
    effortLabel: "Thinking",
    focusLabel: "Focus",
    focusPlaceholder: "Add focus…",
    methodSummary: "Route",
    routeLabel: "Backend",
    routeApp: "Desktop · Swarm",
    routeCli: "Official agy CLI",
    submitReview: "Request Review",
    waitingReview: "Waiting for review…",
    requestedReview: "Review requested.",
    waitTimeout: "Still waiting. Check the active chat.",
    sendFailed: "Open from a chat side pane and retry.",
    noResult: "No review result received.",
    sourceCli: "Official Antigravity CLI",
    sourceCodex: "Codex CLI (External Harness)",
    recommendation: "Advice: ",
    triggerTitle: "{provider} Review",
    triggerWithPreset: "{provider} Review ({model} · {effort})",
    tooltip: "Reviews with {provider} after the main reply, up to {n} rounds",
    tooltipAuto: "Reviews with {provider} after the main reply (auto rounds)",
    overdriveSuffix: " · Max",
    lgtmEgg: "Careful review guaranteed — no blind LGTM 😉",
    motto1: "✦ May every revision land an APPROVE on round 1",
    motto2: "✦ No edge case escapes a careful second pair of eyes",
    motto3: "✦ Dual-model review guard active",
  },
  "zh-CN": {
    appTitle: "Review Desk",
    connected: "已连接",
    disconnected: "未连接",
    saved: "已保存",
    refreshed: "模型已更新",
    tabSettings: "设置",
    tabReview: "单次审查",
    language: "界面语言",
    autoReview: "自动复审",
    reviewerProvider: "审查系列",
    quotaFallback: "Claude 额度耗尽自动切 Gemini",
    claudeDefaultTitle: "Claude 默认审阅",
    geminiDefaultTitle: "Gemini 默认审阅",
    codexDefaultTitle: "Codex · GPT 默认审阅",
    badgeActive: "当前",
    badgeFallback: "降级备用",
    badgeExternal: "外部 Codex",
    quotaExhaustedPill: "Claude {reason}额度已用尽 → Gemini",
    footerFallbackHint: "Claude {reason}额度用尽 → 自动切 {model} · {effort}",
    reason5h: "5h",
    reasonWeekly: "周",
    reasonBoth: "5h/周",
    fallbackSuffix: "（额度降级）",
    defaultModel: "模型",
    refreshModels: "刷新模型列表",
    refreshFailed: "刷新模型失败。",
    thinking: "思考强度",
    maxRounds: "最大协商轮数",
    roundsAuto: "自动",
    roundsAutoBadge: "自动 · 主模型拍板",
    roundsValue: "{n} 轮",
    roundSingular: "{n} 轮",
    savedFocus: "常用审查重点",
    clear: "清空",
    noSavedFocus: "暂无常用词",
    saveFailed: "保存失败，请重试。",
    loadFailed: "读取设置失败。",
    openInAntigravity: "请在 Antigravity 中打开此面板。",
    sidebarHint: "请在对话侧栏发起单次审查。",
    modelLabel: "审查模型",
    effortLabel: "思考强度",
    focusLabel: "审查重点",
    focusPlaceholder: "输入重点…",
    methodSummary: "调用方式",
    routeLabel: "入口",
    routeApp: "桌面端 · Swarm",
    routeCli: "官方 agy CLI",
    submitReview: "请求审查",
    waitingReview: "等待审查结果…",
    requestedReview: "已请求审查。",
    waitTimeout: "还未收到审查结果。请查看主对话是否仍在运行。",
    sendFailed: "未能发到当前对话。请从任务对话侧栏重试。",
    noResult: "未取得审查结果。",
    sourceCli: "官方 Antigravity CLI",
    sourceCodex: "Codex CLI（外部 Harness）",
    recommendation: "建议：",
    triggerTitle: "{provider} 复审",
    triggerWithPreset: "{provider} 复审（{model} · {effort}）",
    tooltip: "主模型完成后交 {provider} 复审，最多 {n} 轮",
    tooltipAuto: "主模型完成后交 {provider} 复审（自动协商轮数）",
    overdriveSuffix: " · 全力推演",
    lgtmEgg: "放心，我会认真看，绝不盲目 LGTM 😉",
    motto1: "✦ 彩蛋解锁：愿你的每次改动都一次 APPROVE",
    motto2: "✦ 彩蛋：没有边界条件能逃过审查员的法眼",
    motto3: "✦ 彩蛋：双模型复审护航中",
  },
};

export function t(lang, key, vars = {}) {
  const dict = MESSAGES[normalizeLanguage(lang)];
  let str = dict[key] ?? MESSAGES.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, String(v));
  }
  return str;
}
