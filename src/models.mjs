export const PROVIDERS = ["claude", "gemini"];
export const EFFORT_ORDER = ["off", "minimal", "low", "medium", "high", "xhigh", "max", "default"];
export const LEGACY_MODEL_MAP = {
  sonnet: "claude-sonnet-5-5",
  opus: "claude-opus-5-5",
};

const EFFORT_ID_RE = /^(.+?)-(off|minimal|low|medium|high|xhigh|max)$/i;
const EFFORT_LABEL_RE = /\s*\((off|minimal|low|medium|high|xhigh|max)(?:\s+thinking)?\)\s*$/i;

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
  updatedAt: 0,
};

export function isOrchestratorModel(id = "", label = "") {
  return /orchestrator/i.test(String(id)) || /orchestrator/i.test(String(label));
}

export function providerOfModel(modelKeyOrId = "") {
  return /^gemini/i.test(String(modelKeyOrId).trim()) ? "gemini" : "claude";
}

function stripProviderPrefix(provider, fullLabel) {
  const cleaned = provider === "gemini"
    ? fullLabel.replace(/^gemini\s+/i, "").trim()
    : fullLabel.replace(/^claude\s+/i, "").trim();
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
    claude: claudeList.length > 0 ? claudeList : cloneModels(DEFAULT_CATALOG.claude),
    gemini: geminiList.length > 0 ? geminiList : cloneModels(DEFAULT_CATALOG.gemini),
    updatedAt: Date.now(),
  };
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
      updatedAt: 0,
    };
  }
  return {
    claude: sanitizeModelList("claude", raw.claude),
    gemini: sanitizeModelList("gemini", raw.gemini),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

function pickEffort(efforts, requested = "medium") {
  const req = typeof requested === "string" ? requested.toLowerCase().trim() : "medium";
  const exact = efforts.find((e) => e.key === req);
  if (exact) return exact;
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
