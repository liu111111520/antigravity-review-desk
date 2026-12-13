import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fetchLiveModelCatalog } from "../model-sync.mjs";
import { fetchQuotaStatus } from "../quota-sync.mjs";
import { publicSettings, readState, resolveStatePath, updateCatalog, updateQuota, updateSettings } from "./state.mjs";

const env = process.env;
const world = "ReviewDeskFooter";
const binding = "reviewDeskSync";
const statePath = resolveStatePath({ env });
const MODEL_REFRESH_TTL_MS = 6 * 60 * 60 * 1000;
const MODEL_RETRY_COOLDOWN_MS = 60 * 1000;
const QUOTA_REFRESH_TTL_MS = 2 * 60 * 1000;
const QUOTA_RETRY_COOLDOWN_MS = 60 * 1000;
const CONNECT_DEBOUNCE_MS = 10 * 1000;
const validPort = (port) => Number.isInteger(port) && port > 0 && port <= 65535;
const windowsAppData = env.APPDATA || join(homedir(), "AppData", "Roaming");
const desktopData = process.platform === "win32" ? windowsAppData : process.platform === "darwin"
  ? join(homedir(), "Library", "Application Support") : env.XDG_CONFIG_HOME || join(homedir(), ".config");

async function composerOrigin() {
  const httpPort = Number(/^(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(env.ANTIGRAVITY_LS_ADDRESS ?? "")?.[1]);
  if (!validPort(httpPort)) return null;
  const data = env.ANTIGRAVITY_EXECUTABLE_DATA_DIR;
  const root = data ? resolve(data, "../../../..") : join(homedir(), ".gemini", "antigravity");
  const hub = JSON.parse(await readFile(join(root, "daemon", `hub_${httpPort}.json`), "utf8"));
  if (hub.httpPort !== httpPort || !validPort(hub.httpsPort)) return null;
  return new URL(`https://127.0.0.1:${hub.httpsPort}`).origin;
}

function sameOrigin(value, origin) {
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password;
  } catch {
    return false;
  }
}

function socketFor(target, port, origin) {
  const { type, id, url, webSocketDebuggerUrl } = target;
  if (type !== "page" || typeof id !== "string" || !/^[\da-f-]{16,64}$/i.test(id) || !sameOrigin(url, origin)) return null;
  const ws = new URL(`ws://127.0.0.1:${port}/devtools/page/${id}`);
  return webSocketDebuggerUrl === ws.href ? ws.href : null;
}

async function discover(origin) {
  const file = join(desktopData, "Antigravity", "DevToolsActivePort");
  const raw = (await readFile(file, "utf8")).split(/\r?\n/, 1)[0].trim();
  const port = Number(raw);
  if (!/^\d{1,5}$/.test(raw) || !validPort(port)) return [];
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    redirect: "error", signal: AbortSignal.timeout(2300),
  });
  if (!response.ok) throw new Error("Local desktop discovery failed");
  return (await response.json()).map((target) => socketFor(target, port, origin)).filter(Boolean);
}

class Page {
  constructor(url, onEvent) {
    this.socket = new WebSocket(url);
    this.calls = new Map();
    this.sequence = 0;
    this.socket.addEventListener("message", ({ data }) => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (message.id) {
        const callback = this.calls.get(message.id);
        callback?.(message);
      } else {
        onEvent(message.method, message.params);
      }
    });
    this.ready = new Promise((resolveReady, reject) => {
      const timer = setTimeout(() => { this.close(); reject(new Error("Connection timed out")); }, 2500);
      this.socket.addEventListener("open", () => { clearTimeout(timer); resolveReady(); }, { once: true });
      this.socket.addEventListener("close", () => {
        clearTimeout(timer);
        reject(new Error("Desktop connection closed"));
        for (const finish of this.calls.values()) finish({ error: true });
      }, { once: true });
      this.socket.addEventListener("error", () => this.close(), { once: true });
    });
  }

  async call(method, params) {
    await this.ready;
    if (this.socket.readyState !== WebSocket.OPEN) throw new Error("Desktop connection closed");
    return new Promise((resolveCall, reject) => {
      const id = ++this.sequence;
      const finish = (message) => {
        clearTimeout(timer);
        this.calls.delete(id);
        if (message.error) reject(new Error(`${method} failed`));
        else resolveCall(message.result);
      };
      const timer = setTimeout(() => finish({ error: true }), 2500);
      this.calls.set(id, finish);
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() { this.socket.close(); }
  get closed() { return this.socket.readyState >= WebSocket.CLOSING; }
}

const widget = await readFile(new URL("./footer-widget.js", import.meta.url), "utf8");

async function attach(url, origin, initialState, onSync) {
  let context;
  const page = new Page(url, (method, params) => {
    if (method === "Runtime.executionContextsCleared" ||
        (method === "Runtime.executionContextDestroyed" && params.executionContextId === context)) {
      if (context) page.close();
      return;
    }
    if (method === "Runtime.bindingCalled" && params.name === binding && context &&
        params.executionContextId === context && typeof params.payload === "string" &&
        params.payload.length <= 8192) {
      let patch;
      try {
        patch = JSON.parse(params.payload);
      } catch {
        return;
      }
      if (patch && typeof patch === "object" && !Array.isArray(patch)) {
        onSync(patch);
      }
    }
  });
  const evaluate = (expression) => page.call("Runtime.evaluate", {
    expression, contextId: context, returnByValue: true, awaitPromise: true,
  });
  try {
    await page.call("Runtime.enable");
    const { frameTree } = await page.call("Page.getFrameTree");
    if (!sameOrigin(frameTree?.frame?.url, origin)) throw new Error("Unexpected desktop frame");
    await page.call("Runtime.addBinding", { name: binding, executionContextName: world });
    const isolated = await page.call("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: world });
    context = isolated.executionContextId;
    const check = await evaluate("location.origin");
    if (check.result?.value !== origin) throw new Error("Desktop origin changed");
    const mounted = await evaluate(widget);
    if (mounted.exceptionDetails) throw new Error("Could not mount composer widget");
    await evaluate(`globalThis.__reviewDeskFooter?.applyState(${JSON.stringify(initialState)})`).catch(() => {});
    return {
      get closed() { return page.closed; },
      async heartbeat() {
        const response = await evaluate("globalThis.__reviewDeskFooter?.heartbeat()");
        return response.result?.value === true;
      },
      async syncState(settings) {
        if (page.closed) return;
        await evaluate(`globalThis.__reviewDeskFooter?.applyState(${JSON.stringify(settings)})`).catch(() => {});
      },
      async dispose() {
        await evaluate("globalThis.__reviewDeskFooter?.dispose()").catch(() => {});
        page.close();
      },
    };
  } catch (error) {
    page.close();
    throw error;
  }
}

const pages = new Map();
let stopped = false;
let previousState;
let lastUpdatedAt = -1;
let writeQueue = Promise.resolve();
let pendingSyncs = 0;
let modelSyncInFlight = null;
let lastModelSyncOk = 0;
let lastModelSyncAttempt = 0;
let lastModelSyncError = "";
let quotaSyncInFlight = null;
let lastQuotaSyncOk = 0;
let lastQuotaSyncAttempt = 0;
let lastQuotaSyncError = "";

function log(state) {
  if (state !== previousState) console.log(`[Review Desk] ${state}`);
  previousState = state;
}

function broadcast(settings) {
  return Promise.all([...pages.values()].map((page) => page.syncState(settings).catch(() => {})));
}

function queueSync(rawPatch) {
  const { _recordFocus, catalog: _ignoredCatalog, ...patch } = rawPatch;
  pendingSyncs += 1;
  writeQueue = writeQueue.then(async () => {
    let saved = null;
    try {
      saved = await updateSettings(statePath, patch, { recordFocus: Boolean(_recordFocus) });
      lastUpdatedAt = saved.updatedAt;
    } finally {
      pendingSyncs = Math.max(0, pendingSyncs - 1);
    }
    if (saved && pendingSyncs === 0) {
      await broadcast(saved);
    }
    if (saved && saved.enabled && saved.provider === "claude" && saved.fallbackToGeminiOnQuota) {
      refreshQuota({ force: false });
    }
  }).catch(() => {});
}

function refreshModels({ force = false } = {}) {
  const now = Date.now();
  if (modelSyncInFlight) return modelSyncInFlight;
  if (force && lastModelSyncOk > 0 && now - lastModelSyncOk < CONNECT_DEBOUNCE_MS) {
    return Promise.resolve();
  }
  if (!force) {
    if (lastModelSyncOk > 0 && now - lastModelSyncOk < MODEL_REFRESH_TTL_MS) return Promise.resolve();
    if (now - lastModelSyncAttempt < MODEL_RETRY_COOLDOWN_MS) return Promise.resolve();
  }
  lastModelSyncAttempt = now;
  modelSyncInFlight = (async () => {
    try {
      const catalog = await fetchLiveModelCatalog({ timeoutMs: 15000 });
      lastModelSyncOk = Date.now();
      lastModelSyncError = "";
      let syncedCounts = "";
      const save = writeQueue.then(async () => {
        const saved = await updateCatalog(statePath, catalog);
        lastUpdatedAt = saved.updatedAt;
        syncedCounts = `${saved.catalog.claude.length} Claude, ${saved.catalog.gemini.length} Gemini, and ${saved.catalog.codex.length} Codex`;
        await broadcast(saved);
      });
      writeQueue = save.catch(() => {});
      await save;
      console.log(`[Review Desk] Synced ${syncedCounts} models`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg !== lastModelSyncError) {
        lastModelSyncError = msg;
        console.warn("[Review Desk] Model sync deferred; using the saved or built-in catalog.");
      }
    } finally {
      modelSyncInFlight = null;
    }
  })();
  return modelSyncInFlight;
}

function refreshQuota({ force = false } = {}) {
  const now = Date.now();
  if (quotaSyncInFlight) return quotaSyncInFlight;
  if (force && lastQuotaSyncOk > 0 && now - lastQuotaSyncOk < CONNECT_DEBOUNCE_MS) {
    return Promise.resolve();
  }
  if (!force) {
    if (lastQuotaSyncOk > 0 && now - lastQuotaSyncOk < QUOTA_REFRESH_TTL_MS) return Promise.resolve();
    if (now - lastQuotaSyncAttempt < QUOTA_RETRY_COOLDOWN_MS) return Promise.resolve();
  }
  lastQuotaSyncAttempt = now;
  quotaSyncInFlight = (async () => {
    try {
      const quota = await fetchQuotaStatus({ timeoutMs: 12000 });
      lastQuotaSyncOk = Date.now();
      lastQuotaSyncError = "";
      const save = writeQueue.then(async () => {
        const saved = await updateQuota(statePath, quota);
        lastUpdatedAt = saved.updatedAt;
        await broadcast(saved);
      });
      writeQueue = save.catch(() => {});
      await save;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg !== lastQuotaSyncError) {
        lastQuotaSyncError = msg;
        console.warn("[Review Desk] Quota check deferred; will retry periodically.");
      }
    } finally {
      quotaSyncInFlight = null;
    }
  })();
  return quotaSyncInFlight;
}

async function refresh() {
  const hadPages = pages.size > 0;
  try {
    const origin = await composerOrigin();
    const targets = origin ? await discover(origin) : [];
    const current = publicSettings(await readState(statePath));
    for (const [url, page] of pages) {
      if (page.closed || !targets.includes(url) || !await page.heartbeat().catch(() => false)) {
        await page.dispose();
        pages.delete(url);
      }
    }
    for (const url of targets) {
      if (stopped) return;
      if (pages.has(url)) continue;
      const page = await attach(url, origin, current, queueSync).catch(() => null);
      if (page) pages.set(url, page);
    }
    if (!hadPages && pages.size > 0) {
      refreshModels({ force: true });
      refreshQuota({ force: true });
    } else {
      refreshModels({ force: false });
      if (pages.size > 0 && current.provider === "claude" && current.fallbackToGeminiOnQuota) {
        refreshQuota({ force: false });
      }
    }
    if (current.updatedAt !== lastUpdatedAt) {
      lastUpdatedAt = current.updatedAt;
      await broadcast(current);
    }
    log(pages.size ? "Connected to the desktop composer" : "Waiting for the desktop composer");
  } catch {
    log("Waiting for the desktop's existing local debug connection");
  } finally {
    if (!stopped) setTimeout(refresh, 3400);
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    stopped = true;
    await writeQueue.catch(() => {});
    await Promise.all([...pages.values()].map((page) => page.dispose()));
    process.exit();
  });
}

refreshModels({ force: true });
refreshQuota({ force: true });
await refresh();
