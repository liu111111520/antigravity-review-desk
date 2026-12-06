import { spawn } from "node:child_process";
import { access, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join } from "node:path";
import { parseCodexModelsOutput } from "./models.mjs";
import { buildReviewPrompt, reportSchema, reviewModel, validateReport } from "./review.mjs";

const MAX_STDOUT_BYTES = 2_000_000;
const MAX_STDERR_BYTES = 24_000;

async function fileExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

export async function codexBinary() {
  if (typeof process.env.REVIEW_DESK_CODEX_PATH === "string" && process.env.REVIEW_DESK_CODEX_PATH.trim()) {
    return process.env.REVIEW_DESK_CODEX_PATH.trim();
  }

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
    const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    const binRoot = join(localAppData, "OpenAI", "Codex", "bin");
    try {
      const entries = await readdir(binRoot, { withFileTypes: true });
      const hits = [];
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const candidate = join(binRoot, entry.name, "codex.exe");
        try {
          const info = await stat(candidate);
          if (info.isFile()) hits.push({ path: candidate, mtimeMs: info.mtimeMs });
        } catch {
          // Ignore incomplete or unreadable Codex Desktop binary slots.
        }
      }
      if (hits.length > 0) {
        hits.sort((a, b) => b.mtimeMs - a.mtimeMs);
        return hits[0].path;
      }
    } catch {
      // Fall through to standard CLI install paths.
    }

    for (const candidate of [
      join(appData, "npm", "codex.cmd"),
      join(localAppData, "pnpm", "codex.cmd"),
      join(homedir(), ".local", "bin", "codex.exe"),
      join(localAppData, "Microsoft", "WindowsApps", "codex.exe"),
    ]) {
      if (await fileExists(candidate)) return candidate;
    }

    for (const dir of String(process.env.PATH || "").split(delimiter).filter(Boolean)) {
      for (const name of ["codex.exe", "codex.cmd", "codex.bat"]) {
        const candidate = join(dir, name);
        if (await fileExists(candidate)) return candidate;
      }
    }
    return "codex";
  }

  for (const candidate of [
    "/Applications/Codex.app/Contents/Resources/codex",
    join(homedir(), ".local", "bin", "codex"),
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
  ]) {
    if (await fileExists(candidate)) return candidate;
  }
  for (const dir of String(process.env.PATH || "").split(delimiter).filter(Boolean)) {
    const candidate = join(dir, "codex");
    if (await fileExists(candidate)) return candidate;
  }
  return "codex";
}

function quoteCmdArg(arg) {
  const s = String(arg);
  if (!s) return '""';
  if (!/[\s"&|<>^()=!]/.test(s)) return s;
  return `"${s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, "$1$1")}"`;
}

function spawnCommand(executable, args, options) {
  if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(executable)) {
    const commandLine = `"${[executable, ...args].map(quoteCmdArg).join(" ")}"`;
    return spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", commandLine], {
      ...options,
      windowsVerbatimArguments: true,
    });
  }
  return spawn(executable, args, options);
}

function runCodexProcess(executable, args, {
  cwd,
  stdinText = null,
  timeoutMs = 180_000,
  maxStdoutChars = MAX_STDOUT_BYTES,
  timeoutMessage,
  signal,
}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("审查已取消。"));
      return;
    }
    const child = spawnCommand(executable, args, {
      cwd,
      env: { ...process.env },
      windowsHide: true,
      stdio: [stdinText == null ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let stopReason;
    const stop = (reason) => {
      if (stopReason) return;
      stopReason = reason;
      if (process.platform === "win32" && child.pid) {
        try {
          spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
            windowsHide: true,
            stdio: "ignore",
          }).on("error", () => {});
        } catch {
          // Fall back to direct child termination.
        }
      }
      child.kill();
    };
    const abort = () => stop("审查已取消。");
    const timeout = setTimeout(() => stop(timeoutMessage || "Codex 审查超时。可缩小送审范围后重试。"), timeoutMs);
    signal?.addEventListener("abort", abort, { once: true });

    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      if (stdout.length + chunk.length <= maxStdoutChars) stdout += chunk;
      else stop("Codex CLI 输出超出预期。");
    });
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-MAX_STDERR_BYTES);
    });

    if (stdinText != null) {
      child.stdin.on("error", () => {});
      child.stdin.end(stdinText);
    }

    child.once("error", (error) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      reject(new Error(error.code === "ENOENT"
        ? "找不到 Codex CLI（codex）。请安装 OpenAI Codex CLI 或 Codex Desktop 后重试。"
        : "无法启动 Codex CLI。"));
    });
    child.once("close", (code) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      if (stopReason) reject(new Error(stopReason));
      else resolve({ code, stdout, stderr });
    });
  });
}

async function readCachedCodexModels(codexHome) {
  const baseDir = codexHome || process.env.CODEX_HOME || join(homedir(), ".codex");
  const candidates = [];
  let names = [];
  try {
    names = (await readdir(baseDir)).filter((name) => /^models_cache(?:\..+)?\.json$/i.test(name));
  } catch {
    return null;
  }
  for (const name of names) {
    const file = join(baseDir, name);
    try {
      const info = await stat(file);
      if (info.isFile()) candidates.push({ file, mtimeMs: info.mtimeMs });
    } catch {
      // Ignore unreadable cache files.
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const { file } of candidates) {
    try {
      const raw = await readFile(file, "utf8");
      const parsed = parseCodexModelsOutput(raw);
      if (parsed) return parsed;
    } catch {
      // Try next cache candidate.
    }
  }
  return null;
}

export async function fetchCodexModels({ timeoutMs = 10_000, signal, codexHome } = {}) {
  try {
    const executable = await codexBinary();
    const { code, stdout } = await runCodexProcess(executable, ["debug", "models"], {
      cwd: tmpdir(),
      timeoutMs,
      maxStdoutChars: 16_000_000,
      timeoutMessage: "Codex 模型列表刷新超时。",
      signal,
    });
    if (code === 0) {
      const parsed = parseCodexModelsOutput(stdout);
      if (parsed) return parsed;
    }
  } catch {
    // Fall back to Codex desktop/CLI disk model cache if binary invocation fails.
  }

  const cached = await readCachedCodexModels(codexHome);
  if (cached) return cached;
  throw new Error("No latest GPT models returned by Codex CLI or models cache.");
}

function extractFallbackJson(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // Fall through to brace scan.
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function parseCodexResult({ code, outputText = "", stdout = "", stderr = "" }) {
  if (code !== 0) {
    const diagnostic = `${stderr}\n${stdout}`;
    if (/not logged in|please sign in|authentication|unauthorized|\b401\b/i.test(diagnostic)) {
      throw new Error("Codex CLI 需要登录。请在终端或 Codex Desktop 登录后重试。");
    }
    if (/quota|rate limit|usage limit|exhausted|\b429\b/i.test(diagnostic)) {
      throw Object.assign(new Error("Codex CLI 报告额度或频率限制。请查看当前账号的剩余额度。"), {
        code: "QUOTA_EXHAUSTED",
      });
    }
    if (/model.*not found|invalid model|unknown model|not available|not supported/i.test(diagnostic)) {
      throw new Error("当前 Codex 账号未提供所选 GPT 审查模型。请刷新模型列表核对。");
    }
    throw new Error("Codex CLI 没有返回完整审查结果。主对话应保持当前任务状态。");
  }

  const parsed = extractFallbackJson(outputText) || extractFallbackJson(stdout);
  if (!parsed) {
    throw new Error("Codex CLI 没有返回有效 JSON 审查报告。");
  }
  return validateReport(parsed);
}

export async function runCodexReview(input, signal) {
  const selected = reviewModel(input.model, input.effort, input.catalog);
  if (selected.provider !== "codex") {
    throw new Error("请选择有效的 Codex GPT 模型和思考强度。");
  }

  const parent = await realpath(tmpdir());
  const cwd = await mkdtemp(join(parent, "antigravity-review-desk-codex-"));
  const schemaPath = join(cwd, "review-schema.json");
  const outputPath = join(cwd, "review-output.json");

  try {
    await writeFile(schemaPath, JSON.stringify(reportSchema), "utf8");
    const executable = await codexBinary();
    const args = [
      "exec",
      "-m", selected.modelKey,
      "-c", `model_reasoning_effort=${selected.effortKey}`,
      "-c", "approval_policy=never",
      "-s", "read-only",
      "-C", cwd,
      "--skip-git-repo-check",
      "--ephemeral",
      "--ignore-user-config",
      "--ignore-rules",
      "--color", "never",
      "--output-schema", schemaPath,
      "-o", outputPath,
      "-",
    ];
    const timeoutMs = ["xhigh", "max", "ultra"].includes(selected.effortKey) ? 360_000 : 180_000;
    const outcome = await runCodexProcess(executable, args, {
      cwd,
      stdinText: buildReviewPrompt(input),
      timeoutMs,
      timeoutMessage: "Codex CLI 审查超时。可缩小送审范围后重试。",
      signal,
    });
    let outputText = "";
    try {
      outputText = await readFile(outputPath, "utf8");
    } catch {
      outputText = "";
    }
    return parseCodexResult({ ...outcome, outputText });
  } finally {
    if (dirname(cwd) === parent && basename(cwd).startsWith("antigravity-review-desk-codex-")) {
      await rm(cwd, { recursive: true, force: true, maxRetries: 2 }).catch(() => {});
    }
  }
}
