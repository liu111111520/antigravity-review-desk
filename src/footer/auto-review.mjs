import { effortLabel, providerName } from "../i18n.mjs";
import { DEFAULT_CATALOG, resolveSelection } from "../models.mjs";
import { isClaudeQuotaExhausted } from "../quota.mjs";

export const reviewStart = "〔Review Desk · 本条自动复审〕";
export const maxFocusLength = 480;
export const AUTO_ROUNDS = "auto";
export const defaultMaxRounds = AUTO_ROUNDS;
export const minRounds = 1;
export const maxRoundsLimit = 8;
export const autoReviewSkill = "review-desk-auto-review";
export const workerMarker = "[ReviewDesk:Worker]";

export function normalizeMaxRounds(value) {
  if (value === undefined || value === null || value === "" || value === AUTO_ROUNDS) {
    return AUTO_ROUNDS;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return AUTO_ROUNDS;
  return Math.max(minRounds, Math.min(maxRoundsLimit, Math.round(num)));
}

export const clampRounds = normalizeMaxRounds;

function sanitizeFocus(focus = "") {
  return String(focus)
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maxFocusLength)
    .replaceAll(reviewStart, "［Review Desk］");
}

export function buildAutoReviewInstruction({
  requestId,
  provider,
  model,
  effort,
  providerDefaults,
  fallbackToGeminiOnQuota = true,
  quota = null,
  focus = "",
  maxRounds: roundsInput = defaultMaxRounds,
  catalog = DEFAULT_CATALOG,
}) {
  const primary = resolveSelection(catalog, { provider, model, effort });
  const geminiFallback = resolveSelection(catalog, {
    provider: "gemini",
    model: providerDefaults?.gemini?.model,
    effort: providerDefaults?.gemini?.effort,
  });
  const quotaStatus = primary.provider === "claude" && fallbackToGeminiOnQuota
    ? isClaudeQuotaExhausted(quota)
    : { exhausted: false, reason: null, resetAt: null };
  const reviewer = quotaStatus.exhausted ? geminiFallback : primary;
  const brand = providerName(reviewer.provider);
  const effortText = effortLabel("zh-CN", reviewer.effortKey);
  const geminiEffortText = effortLabel("zh-CN", geminiFallback.effortKey);
  const rounds = normalizeMaxRounds(roundsInput);
  const isAuto = rounds === AUTO_ROUNDS;
  const roundsLabel = isAuto ? "轮数：自动协商" : `最多 ${rounds} 轮`;
  const emphasis = sanitizeFocus(focus);

  if (reviewer.provider === "codex") {
    const codexClosingRule = isAuto
      ? `主模型（Leader）与外部 Codex GPT 审查员按需多轮协商并验证修改，每轮递增调用的 request_id 后缀（${requestId}-r1、${requestId}-r2...），由主模型掌握最终决定权：当 GPT 对最新交付明确 APPROVE 且主模型同意时达成一致；若主模型经证据核实确认关键问题已收敛且继续迭代无实质收益，或出现重复分歧、权限/额度受阻、需用户决定时，主模型应明确说明是否结束复审及理由，避免无意义循环。保留原有权限与审批。最终在当前对话汇报实际模型、有效轮次、来源（Codex CLI）与结论。`
      : `主模型核实建议并在用户授权内修改验证后再次调用 run_cli_review 复审（request_id 递增为 ${requestId}-r2 等）。仅当 GPT 对最新交付明确 APPROVE 且主模型同意时才报告达成一致。总计最多 ${rounds} 轮；无进展、受阻或需用户决定时报告“尚未达成一致”。保留原有权限与审批。最终在当前对话汇报实际模型、有效轮次、来源（Codex CLI）与结论。`;
    return [
      `【必须执行：Review Desk 后台自动复审】目标审查员：${reviewer.fullLabel} · ${effortText}（Codex CLI: ${reviewer.modelKey} / effort=${reviewer.effortKey}） · request_id=${requestId} · ${roundsLabel}`,
      emphasis ? `审查重点：${JSON.stringify(emphasis)}` : "",
      `仅针对本条用户任务生效。请加载技能 ${autoReviewSkill}。如果你当前处于 Plan Mode（规划模式），必须在最终执行计划的收尾阶段明确纳入本外部 Codex GPT 复审与修订闭环，绝不能跳过。`,
      `先完成本条任务交付与可行验证（需用户审批的步骤留待批准），再收集当前任务目标、实施方案或相关代码差异、验证结果（排除密钥与无关信息，最多 36000 字符），调用 Review Desk（review-desk_desk）的 review_desk MCP 工具（action="run_cli_review"）提交给外部只读 Codex CLI：request_id="${requestId}-r1"、model="${reviewer.modelKey}"、effort="${reviewer.effortKey}"${emphasis ? `、focus=${JSON.stringify(emphasis)}` : ""}。不要启动 Antigravity Swarm 冒充 GPT 模型。`,
      codexClosingRule,
    ].filter(Boolean).join("\n");
  }

  let fallbackNotice = "";
  let runtimeFallbackRule = "";
  if (quotaStatus.exhausted) {
    const reasonText = quotaStatus.reason === "5h" ? "5h" : quotaStatus.reason === "weekly" ? "周" : "5h 与周";
    const resetSuffix = quotaStatus.resetAt ? `（预计重置：${quotaStatus.resetAt}）` : "";
    fallbackNotice = `【额度自动降级】检测到 Claude ${reasonText}额度已用尽${resetSuffix}，已自动切换为预设 Gemini 审查员：${geminiFallback.fullLabel} · ${geminiEffortText}（${geminiFallback.id}），请在最终汇报中说明已自动降级。`;
  } else if (primary.provider === "claude" && fallbackToGeminiOnQuota) {
    runtimeFallbackRule = `额度降级规则：若审查期间 Claude 出现 5h/周额度耗尽（如 RESOURCE_EXHAUSTED、429 或 quota reached），不要中断或等待，立即自动改用（或通过 swarm model 切换至）预设 Gemini 审查员 ${geminiFallback.fullLabel} · ${geminiEffortText}（${geminiFallback.id}）完成复审，并在最终汇报中说明自动降级原因与实际模型。`;
  }

  const closingRule = isAuto
    ? `主模型（Leader）与 ${brand} 审查员按需多轮协商并验证修改，由主模型掌握最终决定权：当 ${brand} 对最新交付明确 APPROVE 且主模型同意时达成一致；若主模型经证据核实确认关键问题已收敛且继续迭代无实质收益，或出现重复分歧、权限/额度受阻、需用户决定时，主模型应明确说明是否结束复审及理由，避免无意义循环。保留原有权限与审批。最终在当前对话汇报实际模型、有效轮次、看板来源与结论。`
    : `主模型核实建议并在用户授权内修改验证后交回同一审查员复审。仅当 ${brand} 对最新交付明确 APPROVE 且主模型同意时才报告达成一致。总计最多 ${rounds} 轮；无进展、受阻或需用户决定时报告“尚未达成一致”。保留原有权限与审批。最终在当前对话汇报实际模型、有效轮次、看板来源与结论。`;

  return [
    `【必须执行：Review Desk 后台自动复审】目标审查员：${reviewer.fullLabel} · ${effortText}（${reviewer.id}） · request_id=${requestId} · ${roundsLabel}`,
    fallbackNotice,
    emphasis ? `审查重点：${JSON.stringify(emphasis)}` : "",
    `仅针对本条用户任务生效。请加载技能 ${autoReviewSkill}。如果你当前处于 Plan Mode（规划模式），必须在最终执行计划的收尾阶段明确纳入本 ${brand} Swarm 复审与修订闭环，绝不能跳过。`,
    `先完成本条任务交付与可行验证（需用户审批的步骤留待批准），再使用 Antigravity 原生 Swarm 启动或复用 1 个只读审查员，精确指定模型 ${reviewer.id} 并核对 Swarm 实际记录的模型。`,
    `在交给审查员的 Swarm brief 中必须包含标记 ${workerMarker} 与 request_id=${requestId}（用于防止嵌套会话重复触发复审）。`,
    "要求审查员通过 post_message 显式提及 @coordinator 发回结论（APPROVE / CHANGES_REQUESTED / NEEDS_DISCUSSION）、请求 ID、轮次、所审版本、问题定位与可执行建议。",
    runtimeFallbackRule,
    closingRule,
  ].filter(Boolean).join("\n");
}
