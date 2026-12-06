---
name: review-desk-auto-review
description: 用 Antigravity 原生 Swarm（Claude / Gemini）或外部 Codex CLI（最新 GPT 模型）完成本条任务的自动复审、修改及复查。只在本条对话包含 Review Desk 后台自动复审指令或手动自动复审设置时使用。
---

# Review Desk 自动复审

这份流程辅佐本条用户任务。以本条注入的 Review Desk 后台系统指令（或用户草稿中的 Review Desk 自动复审区块）所指定的实际模型（Claude、Gemini 或外部 Codex GPT，不含 Orchestrator）、审查重点、轮数模式和请求 ID 为准。未开启后台开关且无自动复审指令的任务不要执行本流程。

1. 如果你当前处于 Plan Mode（规划模式），必须在最终提交的执行计划中明确包含「由指定审查员进行复审与闭环修订」步骤，不能遗漏或跳过。主模型（Leader）先交付用户要求的方案、回答或改动，并做可行的验证。用户仍须批准的步骤留待批准。如果没有明确的任务或交付物，请先向用户澄清。保留用户给定的权限、只读要求和范围。
2. 根据指令指定的审查模型选择对应运行后端：
   - **Claude / Gemini（Antigravity 内置 Swarm）**：启用 1 个只读 Swarm 审查员，精确指定型号与思考强度并核对 Swarm 记录的实际模型。若指令提示 Claude 额度已用尽或运行中遇到 Claude 5h/周额度耗尽（`RESOURCE_EXHAUSTED` / `429` / `quota reached`），且未禁用自动降级，立即切换至指令预设的 Gemini 模型继续完成复审并如实说明。在 Swarm brief 中必须附上标记 `[ReviewDesk:Worker]` 与 `request_id=<id>`，要求通过 `post_message` 显式提及 `@coordinator` 发回结论（`APPROVE` / `CHANGES_REQUESTED` / `NEEDS_DISCUSSION`）、请求 ID、轮次、所审版本与可执行建议。
   - **Codex GPT（外部 Harness：`Codex CLI`）**：不要使用 Swarm 冒充 GPT 模型；改为收集本轮需求约束、审查重点、代码改动差异和验证输出（排除密钥与无关内容，最多 36000 字符），调用 Review Desk MCP 工具 `review_desk`（`action="run_cli_review"`）传入 `model`、`effort` 和每轮递增后缀的 `request_id=<id>-r1/-r2/...` 提交外部只读 `codex` CLI 审阅；依据返回结论在授权内核实、修订并再次送审。
3. 轮数模式分两种：
   - **自动协商（默认）**：主模型（Leader）掌握最终决定权，与审查员按需多轮协商并验证修改。只有审查员对最新交付明确 `APPROVE` 且主模型同意时达成一致；若主模型经证据核实确认关键问题已收敛且继续迭代无实质收益，或出现重复分歧而无新证据、权限/额度受阻、需用户决定时，主模型应明确说明是否结束复审及理由，避免无意义循环。
   - **固定上限（1–8 轮）**：总计最多按指令指定的轮数上限执行（含首次审核）。达到上限或受阻时停止并列出未解决问题。
   最终均须在当前任务对话给出实际模型、有效轮次、来源（Swarm 看板或 Codex CLI）、已采纳的修订和最终结论。
