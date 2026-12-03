import { spawn } from "node:child_process";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseAgyModelsOutput } from "./models.mjs";

async function agyBinary() {
  if (process.env.REVIEW_DESK_AGY_PATH) return process.env.REVIEW_DESK_AGY_PATH;
  const candidate = process.platform === "win32"
    ? join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "agy", "bin", "agy.exe")
    : join(homedir(), ".local", "bin", "agy");
  try {
    await access(candidate);
    return candidate;
  } catch {
    return "agy";
  }
}

function runAgyModels(executable, { timeoutMs = 15000, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Model sync aborted"));
      return;
    }
    const child = spawn(executable, ["models"], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error("agy models timed out"));
    }, timeoutMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(new Error("Model sync aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk) => {
      if (stdout.length < 128 * 1024) stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 32 * 1024) stderr += String(chunk);
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(error);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `agy models exited with code ${code}`));
        return;
      }
      resolve(stdout);
    });
  });
}

export async function fetchLiveModelCatalog(options = {}) {
  const executable = await agyBinary();
  const stdout = await runAgyModels(executable, options);
  const parsed = parseAgyModelsOutput(stdout);
  if (!parsed) {
    throw new Error("No Claude or Gemini models returned by agy models.");
  }
  return parsed;
}
