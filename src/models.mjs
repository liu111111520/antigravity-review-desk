export const PROVIDERS = ["claude", "gemini", "codex"];
export const EFFORT_ORDER = ["off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "default"];
export const LEGACY_MODEL_MAP = {
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

const EFFORT_ID_RE = /^(.+?)-(off|minimal|low|medium|high|xhigh|max|ultra)$/i;
const EFFORT_LABEL_RE = /\s*\((off|minimal|low|medium|high|xhigh|max|ultra)(?:\s+thinking)?\)\s*$/i;
const CODEX_EFFORTS = ["low", "medium", "high", "xhigh", "max", "ultra"];

function codexEffortEntries(slug, keys = CODEX_EFFORTS) {
  return keys.map((key) => ({ key, id: `${slug}@${key}` }));
}

export const DEFAULT_CATALOG = {
  claude: [
    {
      key: "claude-sonnet-5-5",
      label: "Sonnet 5.5",
      fullLabel: "Claude Sonnet 5.5",
      efforts: [
        { key: "low", id: "claude-sonnet-5-5-low" },
        { key: "medium", id: "claude-sonnet-5-5-medium" },
        { key: "high", id: "claude-sonnet-5-5-high" },
      ],
    },
    {
      key: "claude-opus-5-5",
      label: "Opus 5.5",
      fullLabel: "Claude Opus 5.5",
      efforts: [
        { key: "low", id: "claude-opus-5-5-low" },
        { key: "medium", id: "claude-opus-5-5-medium" },
        { key: "high", id: "claude-opus-5-5-high" },
      ],
    },
  ],
  gemini: [
    {
      key: "gemini-4-neon",
      label: "4 Neon",
      fullLabel: "Gemini 4 Neon",
      efforts: [
        { key: "low", id: "gemini-4-neon-low" },
        { key: "medium", id: "gemini-4-neon-medium" },
        { key: "high", id: "gemini-4-neon-high" },
        { key: "xhigh", id: "gemini-4-neon-xhigh" },
      ],
    },
    {
      key: "gemini-4-carbon",
      label: "4 Carbon",
      fullLabel: "Gemini 4 Carbon",
      efforts: [
        { key: "low", id: "gemini-4-carbon-low" },
        { key: "medium", id: "gemini-4-carbon-medium" },
        { key: "high", id: "gemini-4-carbon-high" },
      ],
    },
    {
      key: "gemini-4-hydrogen",
      label: "4 Hydrogen",
      fullLabel: "Gemini 4 Hydrogen",
      efforts: [
        { key: "low", id: "gemini-4-hydrogen-low" },
        { key: "medium", id: "gemini-4-hydrogen-medium" },
        { key: "high", id: "gemini-4-hydrogen-high" },
        { key: "xhigh", id: "gemini-4-hydrogen-xhigh" },
      ],
    },
  ],
  codex: [
    {
      key: "gpt-6.2-sol",
      label: "6.2 Sol",
      fullLabel: "GPT-6.2-Sol",
      efforts: codexEffortEntries("gpt-6.2-sol"),
    },
    {
      key: "gpt-6.2-astra",
      label: "6.2 Astra",
      fullLabel: "GPT-6.2-Astra",
      efforts: codexEffortEntries("gpt-6.2-astra"),
    },
  ],
  updatedAt: 0,
};

export function isOrchestratorModel(id = "", label = "") {
  return /orchestrator/i.test(String(id)) || /orchestrator/i.test(String(label));
}

export function providerOfModel(modelKeyOrId = "") {
  const s = String(modelKeyOrId).trim();
  if (/^gemini/i.test(s)) return "gemini";
  if (/^(?:gpt|o[1-9]|codex)/i.test(s)) return "codex";
  return "claude";
}

function stripProviderPrefix(provider, fullLabel) {
  let cleaned = fullLabel;
  if (provider === "gemini") {
    cleaned = fullLabel.replace(/^gemini\s+/i, "").trim();
  } else if (provider === "codex") {
    cleaned = fullLabel
      .replace(/^gpt[-\s]+/i, "")
      .replace(/^(\d+(?:\.\d+)*)-([a-z0-9]+)/i, "$1 $2")
      .trim();
  } else {
    cleaned = fullLabel.replace(/^claude\s+/i, "").trim();
  }
  return cleaned || fullLabel;
}

function sortEfforts(efforts) {
  return [...efforts].sort((a, b) => {
    const ia = EFFORT_ORDER.indexOf(a.key);
    const ib = EFFORT_ORDER.indexOf(b.key);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

function sortProviderModels(provider, models) {
  if (provider !== "claude") return models;
  return [...models].sort((a, b) => {
    const aSonnet = /sonnet/i.test(a.key) ? 0 : 1;
    const bSonnet = /sonnet/i.test(b.key) ? 0 : 1;
    if (aSonnet !== bSonnet) return aSonnet - bSonnet;
    return a.key.localeCompare(b.key);
  });
}

export function parseAgyModelsOutput(stdout) {
  if (typeof stdout !== "string") return null;
  const groups = { claude: new Map(), gemini: new Map() };

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let id = "";
    let displayLabel = "";
    const tabIdx = line.indexOf("\t");
    if (tabIdx > 0) {
      id = line.slice(0, tabIdx).trim();
      displayLabel = line.slice(tabIdx + 1).trim();
    } else {
      const m = /^([a-z0-9][a-z0-9._-]+)\s{2,}(.+)$/i.exec(line);
      if (!m) continue;
      id = m[1].trim();
      displayLabel = m[2].trim();
    }
    if (!id || !/^[a-z0-9][a-z0-9._-]+$/i.test(id)) continue;
    if (isOrchestratorModel(id, displayLabel)) continue;

    let provider = null;
    if (/^claude[-_]/i.test(id) || /^claude\b/i.test(displayLabel)) provider = "claude";
    else if (/^gemini[-_]/i.test(id) || /^gemini\b/i.test(displayLabel)) provider = "gemini";
    if (!provider) continue;

    const idMatch = EFFORT_ID_RE.exec(id);
    const labelMatch = EFFORT_LABEL_RE.exec(displayLabel);
    const baseKey = idMatch ? idMatch[1] : id;
    const effortKey = (idMatch ? idMatch[2] : (labelMatch ? labelMatch[1] : "default")).toLowerCase();
    const fullLabel = (displayLabel.replace(EFFORT_LABEL_RE, "").trim()) || baseKey;
    const shortLabel = stripProviderPrefix(provider, fullLabel);

    let entry = groups[provider].get(baseKey);
    if (!entry) {
      entry = { key: baseKey, label: shortLabel, fullLabel, efforts: [] };
      groups[provider].set(baseKey, entry);
    }
    if (!entry.efforts.some((e) => e.id === id)) {
      entry.efforts.push({ key: effortKey, id });
    }
  }

  const claudeList = sortProviderModels(
    "claude",
    [...groups.claude.values()].map((m) => ({ ...m, efforts: sortEfforts(m.efforts) })),
  );
  const geminiList = sortProviderModels(
    "gemini",
    [...groups.gemini.values()].map((m) => ({ ...m, efforts: sortEfforts(m.efforts) })),
  );

  if (claudeList.length === 0 && geminiList.length === 0) return null;

  return {
    claude: claudeList.length > 0 ? claudeList : null,
    gemini: geminiList.length > 0 ? geminiList : null,
    updatedAt: Date.now(),
  };
}

function compareVersionTuples(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

export function parseCodexModelsOutput(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === "string") {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.models) ? parsed.models : null);
  if (!list) return null;

  const candidates = [];
  let maxVersion = null;

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const vis = typeof item.visibility === "string" ? item.visibility.toLowerCase().trim() : "";
    if (vis === "hide" || vis === "hidden") continue;
    const slug = typeof (item.slug || item.id) === "string" ? (item.slug || item.id).trim() : "";
    if (!slug || isOrchestratorModel(slug, item.display_name || item.name)) continue;
    const verMatch = /^gpt-(\d+(?:\.\d+)*)(?:[-_.].*)?$/i.exec(slug);
    if (!verMatch) continue;
    const versionParts = verMatch[1].split(".").map((n) => Number(n));
    if (versionParts.some((n) => !Number.isFinite(n))) continue;

    if (!maxVersion || compareVersionTuples(versionParts, maxVersion) > 0) {
      maxVersion = versionParts;
    }
    candidates.push({ item, slug, versionParts });
  }

  if (!maxVersion || candidates.length === 0) return null;

  const latest = candidates
    .filter((c) => compareVersionTuples(c.versionParts, maxVersion) === 0)
    .sort((a, b) => {
      const pa = Number.isFinite(Number(a.item.priority)) ? Number(a.item.priority) : 999;
      const pb = Number.isFinite(Number(b.item.priority)) ? Number(b.item.priority) : 999;
      if (pa !== pb) return pa - pb;
      return a.slug.localeCompare(b.slug);
    });

  const result = [];
  const seen = new Set();
  for (const { item, slug } of latest) {
    if (seen.has(slug)) continue;
    seen.add(slug);
    const rawDisplay = typeof (item.display_name || item.name) === "string"
      ? (item.display_name || item.name).trim()
      : slug;
    const fullLabel = rawDisplay || slug;
    const label = stripProviderPrefix("codex", fullLabel);

    const rawLevels = Array.isArray(item.supported_reasoning_levels) ? item.supported_reasoning_levels : [];
    const seenEf = new Set();
    const efforts = [];
    for (const lv of rawLevels) {
      const key = typeof lv === "string"
        ? lv.toLowerCase().trim()
        : (typeof lv?.effort === "string" ? lv.effort.toLowerCase().trim() : "");
      if (!EFFORT_ORDER.includes(key) || seenEf.has(key)) continue;
      seenEf.add(key);
      efforts.push({ key, id: `${slug}@${key}` });
    }
    const finalEfforts = efforts.length > 0
      ? sortEfforts(efforts)
      : codexEffortEntries(slug, ["low", "medium", "high"]);

    result.push({
      key: slug,
      label,
      fullLabel,
      efforts: finalEfforts,
    });
  }

  return result.length > 0 ? result : null;
}

function cloneModels(list) {
  return list.map((m) => ({
    key: m.key,
    label: m.label,
    fullLabel: m.fullLabel,
    efforts: m.efforts.map((e) => ({ key: e.key, id: e.id })),
  }));
}

function sanitizeModelList(provider, rawList) {
  if (!Array.isArray(rawList)) return cloneModels(DEFAULT_CATALOG[provider]);
  const out = [];
  const seenKeys = new Set();
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const key = typeof item.key === "string" ? item.key.trim() : "";
    if (!key || seenKeys.has(key) || isOrchestratorModel(key, item.fullLabel || item.label)) continue;
    if (providerOfModel(key) !== provider) continue;
    const fullLabel = typeof item.fullLabel === "string" && item.fullLabel.trim() ? item.fullLabel.trim() : key;
    const label = typeof item.label === "string" && item.label.trim() ? item.label.trim() : stripProviderPrefix(provider, fullLabel);
    const efforts = [];
    const seenIds = new Set();
    if (Array.isArray(item.efforts)) {
      for (const ef of item.efforts) {
        if (!ef || typeof ef !== "object") continue;
        const efKey = typeof ef.key === "string" ? ef.key.toLowerCase().trim() : "";
        const efId = typeof ef.id === "string" ? ef.id.trim() : "";
        if (!EFFORT_ORDER.includes(efKey) || !efId || seenIds.has(efId) || isOrchestratorModel(efId, "")) continue;
        seenIds.add(efId);
        efforts.push({ key: efKey, id: efId });
      }
    }
    if (efforts.length === 0) continue;
    seenKeys.add(key);
    out.push({ key, label, fullLabel, efforts: sortEfforts(efforts) });
  }
  return out.length > 0 ? sortProviderModels(provider, out) : cloneModels(DEFAULT_CATALOG[provider]);
}

export function normalizeCatalog(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      claude: cloneModels(DEFAULT_CATALOG.claude),
      gemini: cloneModels(DEFAULT_CATALOG.gemini),
      codex: cloneModels(DEFAULT_CATALOG.codex),
      updatedAt: 0,
    };
  }
  return {
    claude: sanitizeModelList("claude", raw.claude),
    gemini: sanitizeModelList("gemini", raw.gemini),
    codex: sanitizeModelList("codex", raw.codex),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

function pickEffort(efforts, requested = "medium") {
  const req = typeof requested === "string" ? requested.toLowerCase().trim() : "medium";
  const exact = efforts.find((e) => e.key === req);
  if (exact) return exact;
  if (req === "ultra") {
    return efforts.find((e) => e.key === "max")
      || efforts.find((e) => e.key === "xhigh")
      || efforts.find((e) => e.key === "high")
      || efforts[efforts.length - 1];
  }
  if (req === "max") {
    return efforts.find((e) => e.key === "xhigh")
      || efforts.find((e) => e.key === "high")
      || efforts[efforts.length - 1];
  }
  if (req === "xhigh") {
    return efforts.find((e) => e.key === "high")
      || efforts.find((e) => e.key === "max")
      || efforts[efforts.length - 1];
  }
  return efforts.find((e) => e.key === "medium")
    || efforts.find((e) => e.key === "high")
    || efforts.find((e) => e.key === "low")
    || efforts[0];
}

export function resolveSelection(catalogInput, { provider, model, effort } = {}) {
  const catalog = normalizeCatalog(catalogInput);
  const rawModel = typeof model === "string" ? model.trim() : "";
  const mappedModel = LEGACY_MODEL_MAP[rawModel] || rawModel;

  const resolvedProvider = PROVIDERS.includes(provider)
    ? provider
    : (mappedModel ? providerOfModel(mappedModel) : "claude");
  const list = catalog[resolvedProvider];

  let selectedModel = list.find((m) => m.key === mappedModel || m.efforts.some((e) => e.id === mappedModel));
  let requestedEffort = effort;
  if (selectedModel && !requestedEffort) {
    const matchedById = selectedModel.efforts.find((e) => e.id === mappedModel);
    if (matchedById) requestedEffort = matchedById.key;
  }
  if (!selectedModel) {
    selectedModel = list[0];
  }

  const picked = pickEffort(selectedModel.efforts, requestedEffort || "medium");
  return {
    provider: resolvedProvider,
    modelKey: selectedModel.key,
    label: selectedModel.label,
    fullLabel: selectedModel.fullLabel,
    effortKey: picked.key,
    id: picked.id,
    model: selectedModel,
  };
}
