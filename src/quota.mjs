const QUOTA_TTL_MS = 6 * 60 * 60 * 1000;

function sanitizeWindow(raw) {
  if (!raw || typeof raw !== "object") return null;
  const pct = Number(raw.remainingPct);
  if (!Number.isFinite(pct)) return null;
  const resetAt = typeof raw.resetAt === "string" && raw.resetAt.trim() ? raw.resetAt.trim() : null;
  return {
    remainingPct: Math.max(0, Math.min(100, pct)),
    resetAt,
  };
}

export function normalizeQuota(raw) {
  if (!raw || typeof raw !== "object") return null;
  const checkedAt = Number(raw.checkedAt);
  if (!Number.isFinite(checkedAt) || checkedAt <= 0) return null;
  const claude = {
    fiveHour: sanitizeWindow(raw.claude?.fiveHour),
    weekly: sanitizeWindow(raw.claude?.weekly),
  };
  const gemini = {
    fiveHour: sanitizeWindow(raw.gemini?.fiveHour),
    weekly: sanitizeWindow(raw.gemini?.weekly),
  };
  if (!claude.fiveHour && !claude.weekly && !gemini.fiveHour && !gemini.weekly) return null;
  return { claude, gemini, checkedAt };
}

export function parseAgyUsageOutput(stdout, now = Date.now()) {
  if (typeof stdout !== "string" || !stdout.trim()) return null;
  const out = {
    claude: { fiveHour: null, weekly: null },
    gemini: { fiveHour: null, weekly: null },
    checkedAt: now,
  };
  let matchedAny = false;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = line.split(/\t+|\s{2,}/).map((c) => c.trim()).filter(Boolean);
    const providerCell = cols[0] || line;
    const windowCell = cols[1] || line;

    let provider = null;
    if (/\bclaude\b/i.test(providerCell)) provider = "claude";
    else if (/\bgemini\b/i.test(providerCell)) provider = "gemini";
    if (!provider) continue;

    let windowKey = null;
    if (/(?:five\s*hour|5\s*h)/i.test(windowCell)) windowKey = "fiveHour";
    else if (/week/i.test(windowCell)) windowKey = "weekly";
    if (!windowKey) continue;

    const pctMatch = /(\d+(?:\.\d+)?)\s*%/.exec(line);
    if (!pctMatch) continue;
    const remainingPct = Math.max(0, Math.min(100, Number(pctMatch[1])));
    const resetMatch = /\d{4}-\d{2}-\d{2}T\S+/.exec(line);
    out[provider][windowKey] = {
      remainingPct,
      resetAt: resetMatch ? resetMatch[0] : null,
    };
    matchedAny = true;
  }

  return matchedAny ? out : null;
}

function isWindowExhausted(win, now) {
  if (!win || !Number.isFinite(win.remainingPct) || win.remainingPct > 0) return false;
  if (!win.resetAt) return true;
  const resetMs = Date.parse(win.resetAt);
  if (!Number.isFinite(resetMs)) return true;
  return resetMs > now;
}

export function isClaudeQuotaExhausted(quota, now = Date.now()) {
  if (!quota || !quota.claude || !Number.isFinite(quota.checkedAt) || quota.checkedAt <= 0) {
    return { exhausted: false, reason: null, resetAt: null };
  }
  if (now - quota.checkedAt > QUOTA_TTL_MS) {
    return { exhausted: false, reason: null, resetAt: null };
  }
  const fiveHour = quota.claude.fiveHour ?? null;
  const weekly = quota.claude.weekly ?? null;
  const fiveEx = isWindowExhausted(fiveHour, now);
  const weekEx = isWindowExhausted(weekly, now);

  if (!fiveEx && !weekEx) {
    return { exhausted: false, reason: null, resetAt: null };
  }
  if (fiveEx && weekEx) {
    const fiveMs = fiveHour?.resetAt ? Date.parse(fiveHour.resetAt) : NaN;
    const weekMs = weekly?.resetAt ? Date.parse(weekly.resetAt) : NaN;
    let resetAt = fiveHour?.resetAt ?? weekly?.resetAt ?? null;
    if (Number.isFinite(fiveMs) && Number.isFinite(weekMs)) {
      resetAt = weekMs >= fiveMs ? weekly.resetAt : fiveHour.resetAt;
    } else if (Number.isFinite(weekMs)) {
      resetAt = weekly.resetAt;
    }
    return { exhausted: true, reason: "5h+weekly", resetAt };
  }
  if (fiveEx) {
    return { exhausted: true, reason: "5h", resetAt: fiveHour?.resetAt ?? null };
  }
  return { exhausted: true, reason: "weekly", resetAt: weekly?.resetAt ?? null };
}
