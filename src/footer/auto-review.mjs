import { effortLabel, providerName } from "../i18n.mjs";
import { DEFAULT_CATALOG, resolveSelection } from "../models.mjs";
import { reviewModel } from "../review.mjs";

export const reviewStart = "〔Review Desk · 本条自动复审〕";
export const reviewEnd = "〔/Review Desk〕";
export const maxFocusLength = 480;
export const defaultMaxRounds = 4;
export const maxRounds = defaultMaxRounds;
export const minRounds = 1;
export const maxRoundsLimit = 8;
export const autoReviewSkill = "review-desk-auto-review";
export const workerMarker = "[ReviewDesk:Worker]";

export function clampRounds(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return defaultMaxRounds;
  return Math.max(minRounds, Math.min(maxRoundsLimit, Math.round(num)));
}

function sanitizeFocus(focus = "") {
  return String(focus)
    .replace(/\r\n?/g, "\n")
    .trim()
    .slice(0, maxFocusLength)
    .replaceAll(reviewStart, "［Review Desk］")
    .replaceAll(reviewEnd, "［/Review Desk］");
}

export function buildAutoReviewInstruction({
  requestId,
  provider,
  model,
  effort,
  focus = "",
  maxRounds: roundsInput = defaultMaxRounds,
  catalog = DEFAULT_CATALOG,
}) {
  const reviewer = resolveSelection(catalog, { provider, model, effort });
  const brand = providerName(reviewer.provider);
  const effortText = effortLabel("zh-CN", reviewer.effortKey);
  const rounds = clampRounds(roundsInput);
  const emphasis = sanitizeFocus(focus);
  return [
    `【必须执行：Review Desk 后台自动复审】目标审查员：${reviewer.fullLabel} · ${effortText}（${reviewer.id}） · request_id=${requestId} · 最多 ${rounds} 轮`,
    emphasis ? `审查重点：${JSON.stringify(emphasis)}` : "",
    `仅针对本条用户任务生效。请加载技能 ${autoReviewSkill}。如果你当前处于 Plan Mode（规划模式），必须在最终执行计划的收尾阶段明确纳入本 ${brand} Swarm 复审与修订闭环，绝不能跳过。`,
    `先完成本条任务交付与可行验证（需用户审批的步骤留待批准），再使用 Antigravity 原生 Swarm 启动或复用 1 个只读审查员，精确指定模型 ${reviewer.id} 并核对 Swarm 实际记录的模型。`,
    `在交给审查员的 Swarm brief 中必须包含标记 ${workerMarker} 与 request_id=${requestId}（用于防止嵌套会话重复触发复审）。`,
    "要求审查员通过 post_message 显式提及 @coordinator 发回结论（APPROVE / CHANGES_REQUESTED / NEEDS_DISCUSSION）、请求 ID、轮次、所审版本、问题定位与可执行建议。",
    `主模型核实建议并在用户授权内修改验证后交回同一审查员复审。仅当 ${brand} 对最新交付明确 APPROVE 且主模型同意时才报告达成一致。总计最多 ${rounds} 轮；无进展、受阻或需用户决定时报告“尚未达成一致”。保留原有权限与审批。最终在当前对话汇报实际模型、有效轮次、看板来源与结论。`,
  ].filter(Boolean).join("\n");
}

export function buildAutoReviewBlock({
  requestId,
  model,
  effort,
  focus = "",
  maxRounds: roundsInput = defaultMaxRounds,
  catalog = DEFAULT_CATALOG,
}) {
  const reviewer = reviewModel(model, effort, catalog);
  const brand = providerName(reviewer.provider);
  const rounds = clampRounds(roundsInput);
  const emphasis = sanitizeFocus(focus);
  return [
    `${reviewStart} ${reviewer.label}（${reviewer.id}） · request_id=${requestId}`,
    emphasis ? `审查重点：${JSON.stringify(emphasis)}` : "",
    `仅审本条任务。加载技能 ${autoReviewSkill}。先完成任务和验证，再以 Antigravity 原生 Swarm 请上述确切模型只读审查；核对实际模型。brief 中附 ${workerMarker}。报告用 post_message 提及 @coordinator，附请求 ID、轮次和结论。`,
    `主模型核实建议，修改并验证后交同一 ${brand} 复审。只有 ${brand} 对最新交付明确 APPROVE 且主模型同意才通过。最多 ${rounds} 轮；无进展、受阻或需用户决定则报告“尚未达成一致”。保留原有权限与审批。在本对话给出模型、轮次、看板来源与结论。`,
    reviewEnd,
  ].filter(Boolean).join("\n");
}

export function reviewBlockOffsets(text) {
  const from = text.indexOf(reviewStart);
  const closing = text.indexOf(reviewEnd);
  if (from < 0 && closing < 0) return null;
  const to = closing + reviewEnd.length;
  if (from < 0 || closing < from || text.indexOf(reviewStart, from + reviewStart.length) >= 0 ||
      text.indexOf(reviewEnd, to) >= 0 ||
      !/^ (?:Claude|Gemini) .{1,90}request_id=[\da-f-]{36}/u.test(text.slice(from + reviewStart.length, closing))) {
    throw new Error("草稿里已有不完整的 Review Desk 设置。请先清理该段设置。");
  }
  return { from, to };
}
