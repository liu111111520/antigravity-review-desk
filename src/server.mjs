import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import packageInfo from "../package.json" with { type: "json" };
import {
  CallToolRequestSchema, ListResourcesRequestSchema, ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { runAgyReview } from "./agy.mjs";
import { runCodexReview } from "./codex.mjs";
import { maxFocusLength, maxRoundsLimit, minRounds } from "./footer/auto-review.mjs";
import {
  MAX_HISTORY_ITEMS,
  MAX_HISTORY_PHRASE_LEN,
  publicSettings,
  readState,
  resolveStatePath,
  updateCatalog,
  updateQuota,
  updateSettings,
} from "./footer/state.mjs";
import { LANGUAGES } from "./i18n.mjs";
import { fetchLiveModelCatalog } from "./model-sync.mjs";
import { EFFORT_ORDER, PROVIDERS, resolveSelection } from "./models.mjs";
import { isClaudeQuotaExhausted } from "./quota.mjs";
import { fetchQuotaStatus } from "./quota-sync.mjs";
import {
  SEVERITIES, TOOL_NAME, VERDICTS, reviewModel, toolSchema, validateReport,
} from "./review.mjs";

const uri = "ui://review-desk/panel.html";
const mimeType = "text/html;profile=mcp-app";
export const SETTINGS_TOOL_NAME = "review_desk_settings";

const tool = {
  name: TOOL_NAME,
  title: "Review Desk",
  description: `打开 Review Desk 面板或回传已由用户从面板发起的审查。空参数只打开面板。
run_cli_review：把当前任务的实际材料作为 evidence 送审并返回报告（Claude/Gemini 走官方 agy CLI，Codex GPT 走本地只读 Codex CLI）。
report_app_review：仅收到 Antigravity Swarm 审查员（Claude/Gemini）的报告并核实其实际模型后使用；须填写 observed_model、source、report。
report_error：无法取得指定审查员的报告时回传原因。每种审查操作都需要原始 request_id、model 和 effort。不要把错误模型记为指定审查员。`,
  inputSchema: toolSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  _meta: {
    ui: { resourceUri: uri },
    "com.google.antigravity/ui": {
      entrypoints: [
        { type: "aux_pane", title: "Review Desk" },
        { type: "global", title: "Review Desk" },
      ],
    },
  },
};

const settingsTool = {
  name: SETTINGS_TOOL_NAME,
  title: "Review Desk Settings",
  description: "Read, save, or refresh Review Desk settings (panel internal only).",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      action: { type: "string", enum: ["get", "save", "refresh_models"], default: "get" },
      language: { type: "string", enum: LANGUAGES },
      provider: { type: "string", enum: PROVIDERS },
      enabled: { type: "boolean" },
      model: { type: "string", minLength: 1, maxLength: 100 },
      effort: { type: "string", enum: EFFORT_ORDER },
      providerDefaults: {
        type: "object",
        additionalProperties: false,
        properties: {
          claude: {
            type: "object",
            additionalProperties: false,
            properties: {
              model: { type: "string", minLength: 1, maxLength: 100 },
              effort: { type: "string", enum: EFFORT_ORDER },
            },
          },
          gemini: {
            type: "object",
            additionalProperties: false,
            properties: {
              model: { type: "string", minLength: 1, maxLength: 100 },
              effort: { type: "string", enum: EFFORT_ORDER },
            },
          },
          codex: {
            type: "object",
            additionalProperties: false,
            properties: {
              model: { type: "string", minLength: 1, maxLength: 100 },
              effort: { type: "string", enum: EFFORT_ORDER },
            },
          },
        },
      },
      fallbackToGeminiOnQuota: { type: "boolean" },
      maxRounds: {
        anyOf: [
          { type: "string", enum: ["auto"] },
          { type: "integer", minimum: minRounds, maximum: maxRoundsLimit },
        ],
      },
      focus: { type: "string", maxLength: maxFocusLength },
      focusHistory: {
        type: "array",
        maxItems: MAX_HISTORY_ITEMS,
        items: { type: "string", maxLength: MAX_HISTORY_PHRASE_LEN },
      },
    },
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  _meta: {
    ui: { visibility: ["app"] },
  },
};

function toolResult(structuredContent, text, isError = false) {
  return { structuredContent, content: [{ type: "text", text }], ...(isError ? { isError: true } : {}) };
}

function formatReport({ model, effort, route, source, fallbackFrom, report, catalog }) {
  const findings = report.findings.map(({ severity, location, issue, recommendation }) =>
    `- ${SEVERITIES[severity]} · ${location} · ${issue} · 建议：${recommendation}`);
  const routeLabel = route === "codex"
    ? "Codex CLI（外部 Harness）"
    : route === "cli"
      ? "官方 Antigravity CLI"
      : "Antigravity 桌面端";
  return [
    `${reviewModel(model, effort, catalog).label} · ${routeLabel}`,
    fallbackFrom ? `额度降级：原定 ${fallbackFrom} 额度已用尽，已自动切换当前 Gemini 审查员` : "",
    source ? `来源：${source}` : "",
    `${VERDICTS[report.verdict]} · ${report.summary}`,
    ...findings,
  ].filter(Boolean).join("\n");
}

function requireText(value, maxLength, description) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new Error(`请提供${description}，最多 ${maxLength} 字符。`);
  }
  return value.trim();
}

function normalizedModel(value) {
  return value.toLowerCase().replace(/[().\s-]+/g, "-").replace(/-+$/g, "");
}

function parseReportedReview(value) {
  if (typeof value !== "string") return validateReport(value);
  const serialized = requireText(value, 32000, "JSON 审查报告");
  let parsed;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("收到的审查报告不是有效的 JSON。请根据审查员的原始报告重新回传。");
  }
  return validateReport(parsed);
}

export function createSettingsHandler(
  customStatePath,
  fetchCatalog = fetchLiveModelCatalog,
  fetchQuota = fetchQuotaStatus,
) {
  return async (input = {}, signal) => {
    try {
      const statePath = customStatePath || resolveStatePath();
      const action = input?.action ?? "get";
      if (action === "get") {
        const current = await readState(statePath);
        return toolResult({ state: "settings", settings: publicSettings(current) }, "Read Review Desk settings.");
      }
      if (action === "save") {
        const patch = {};
        if (typeof input.language === "string") patch.language = input.language;
        if (typeof input.provider === "string") patch.provider = input.provider;
        if (typeof input.enabled === "boolean") patch.enabled = input.enabled;
        if (typeof input.model === "string") patch.model = input.model;
        if (typeof input.effort === "string") patch.effort = input.effort;
        if (input.providerDefaults && typeof input.providerDefaults === "object") {
          patch.providerDefaults = input.providerDefaults;
        }
        if (typeof input.fallbackToGeminiOnQuota === "boolean") {
          patch.fallbackToGeminiOnQuota = input.fallbackToGeminiOnQuota;
        }
        if (input.maxRounds !== undefined) patch.maxRounds = input.maxRounds;
        if (typeof input.focus === "string") patch.focus = input.focus;
        if (Array.isArray(input.focusHistory)) patch.focusHistory = input.focusHistory;
        const saved = await updateSettings(statePath, patch);
        return toolResult({ state: "settings", settings: saved }, "Saved Review Desk settings.");
      }
      if (action === "refresh_models") {
        const fresh = await fetchCatalog({ signal });
        let saved = await updateCatalog(statePath, fresh);
        const quota = await fetchQuota({ signal }).catch(() => null);
        if (quota) saved = await updateQuota(statePath, quota);
        return toolResult({ state: "settings", settings: saved, refreshed: true }, "Refreshed model catalog.");
      }
      throw new Error("Unknown settings action.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update Review Desk settings.";
      return toolResult({ state: "error", message }, message, true);
    }
  };
}

export function createReviewHandler(review = runAgyReview, customStatePath, codexReview = runCodexReview) {
  const requests = new Map();
  const ttl = 30 * 60 * 1000;

  function submit(input, signal, runner = review) {
    const now = Date.now();
    for (const [id, job] of requests) {
      if (job.expires < now) requests.delete(id);
    }
    const signature = createHash("sha256")
      .update(JSON.stringify([input.model, input.effort, input.focus ?? "", input.evidence])).digest("hex");
    const existing = requests.get(input.request_id);
    if (existing) {
      if (existing.signature !== signature) throw new Error("该请求已经送审。请从面板重新发起，或由主模型核对已返回的结果。");
      return existing.promise;
    }
    if (requests.size >= 128) throw new Error("近期审查请求过多，请稍后从面板重试。");
    const promise = Promise.resolve().then(() => runner(input, signal)).catch((error) => {
      if (requests.get(input.request_id)?.promise === promise) {
        requests.delete(input.request_id);
      }
      throw error;
    });
    requests.set(input.request_id, { signature, promise, expires: now + ttl });
    return promise;
  }

  return async (input = {}, signal) => {
    const action = input.action ?? "open";
    if (action === "open") {
      return toolResult({ state: "ready" }, "Review Desk panel is open.");
    }
    const requestId = typeof input.request_id === "string" ? input.request_id : "";
    const effort = input.effort ?? "medium";
    try {
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) {
        throw new Error("缺少有效的审查请求 ID。请通过 Review Desk 发起。");
      }
      const state = await readState(customStatePath || resolveStatePath());
      const selected = reviewModel(input.model, effort, state.catalog);
      const fallbackAllowed = selected.provider === "claude" && state.fallbackToGeminiOnQuota !== false;
      const geminiResolved = resolveSelection(state.catalog, {
        provider: "gemini",
        model: state.providerDefaults?.gemini?.model,
        effort: state.providerDefaults?.gemini?.effort,
      });
      const geminiFallback = reviewModel(geminiResolved.modelKey, geminiResolved.effortKey, state.catalog);
      if (action === "report_error") throw new Error(requireText(input.error, 600, "审查失败原因"));

      let route, report, source, fallbackFrom, fallbackReason;
      let actualModel = selected;
      if (action === "run_cli_review") {
        const evidence = requireText(input.evidence, 36000, "送审材料");
        const focus = input.focus == null ? "" : requireText(input.focus, 600, "审查重点");
        if (selected.provider === "codex") {
          route = "codex";
          report = validateReport(await submit({
            ...input,
            model: selected.modelKey,
            effort: selected.effortKey,
            evidence,
            focus,
            catalog: state.catalog,
          }, signal, codexReview));
        } else {
          route = "cli";
          const isQuotaError = (error) => error?.code === "QUOTA_EXHAUSTED" ||
            /额度|quota|rate limit|exhausted|\b429\b/i.test(error instanceof Error ? error.message : "");
          if (fallbackAllowed && isClaudeQuotaExhausted(state.quota).exhausted) {
            report = validateReport(await submit({
              ...input,
              request_id: `${requestId}:fallback`,
              model: geminiFallback.modelKey,
              effort: geminiFallback.effortKey,
              evidence,
              focus,
              catalog: state.catalog,
            }, signal));
            actualModel = geminiFallback;
            fallbackFrom = selected.id;
            fallbackReason = "claude_quota_exhausted";
          } else {
            try {
              report = validateReport(await submit({ ...input, effort, evidence, focus, catalog: state.catalog }, signal));
            } catch (error) {
              if (!fallbackAllowed || !isQuotaError(error)) throw error;
              report = validateReport(await submit({
                ...input,
                request_id: `${requestId}:fallback`,
                model: geminiFallback.modelKey,
                effort: geminiFallback.effortKey,
                evidence,
                focus,
                catalog: state.catalog,
              }, signal));
              actualModel = geminiFallback;
              fallbackFrom = selected.id;
              fallbackReason = "claude_quota_exhausted";
            }
          }
        }
      } else if (action === "report_app_review") {
        if (selected.provider === "codex") {
          throw new Error("Codex GPT 属于外部 Harness 模型，请使用 run_cli_review 通过本地 Codex CLI 审查，而非 Antigravity Swarm。");
        }
        route = "app";
        const observed = requireText(input.observed_model, 100, "Swarm 的实际模型 ID");
        if (normalizedModel(observed) !== selected.id) {
          if (fallbackAllowed && input.fallback_reason === "claude_quota_exhausted" &&
              normalizedModel(observed) === geminiFallback.id) {
            actualModel = geminiFallback;
            fallbackFrom = selected.id;
            fallbackReason = "claude_quota_exhausted";
          } else {
            throw new Error("Swarm 的实际审查型号或思考强度与选择不一致。请核对 Members 中的模型。");
          }
        }
        source = requireText(input.source, 500, "审查员及其报告来源");
        report = parseReportedReview(input.report);
      } else {
        throw new Error("未知的审查操作。");
      }
      const data = {
        state: "complete",
        requestId,
        route,
        model: actualModel.modelKey,
        effort: actualModel.effortKey,
        ...(fallbackFrom ? { fallbackFrom, fallbackReason } : {}),
        report,
        source,
      };
      return toolResult(data, formatReport({ ...data, catalog: state.catalog }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "未取得有效审查报告。";
      return toolResult({ state: "error", requestId, message }, message, true);
    }
  };
}

export async function startServer() {
  const panel = new URL("./panel.html", import.meta.url);
  const server = new Server({ name: "review-desk", version: packageInfo.version }, {
    capabilities: { tools: {}, resources: {} },
  });
  const review = createReviewHandler();
  const handleSettings = createSettingsHandler();
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [tool, settingsTool] }));
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [{ uri, name: "Review Desk", mimeType }],
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async ({ params }) => {
    if (params.uri !== uri) throw new Error("未知的 Review Desk 资源。");
    const html = await readFile(panel, "utf8");
    return { contents: [{ uri, mimeType, text: html }] };
  });
  server.setRequestHandler(CallToolRequestSchema, async ({ params }, { signal }) => {
    if (params.name === SETTINGS_TOOL_NAME) return handleSettings(params.arguments, signal);
    if (params.name !== TOOL_NAME) return toolResult({ state: "error" }, "未知的 Review Desk 工具。", true);
    return review(params.arguments, signal);
  });
  await server.connect(new StdioServerTransport());
}
