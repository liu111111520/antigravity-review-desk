import { spawn } from "node:child_process";
import { agyBinary, authEnvironment } from "./agy.mjs";
import { parseAgyUsageOutput } from "./quota.mjs";

function runAgyUsage(executable, { timeoutMs = 12000, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Quota check aborted"));
      return;
    }
    const child = spawn(executable, ["usage"], {
      env: authEnvironment(),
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
      reject(new Error("agy usage timed out"));
    }, timeoutMs);

    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(new Error("Quota check aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk) => {
      if (stdout.length < 64 * 1024) stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 16 * 1024) stderr += String(chunk);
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
        reject(new Error(stderr.trim() || `agy usage exited with code ${code}`));
        return;
      }
      resolve(stdout);
    });
  });
}

export async function fetchQuotaStatus(options = {}) {
  const executable = await agyBinary();
  const stdout = await runAgyUsage(executable, options);
  const parsed = parseAgyUsageOutput(stdout);
  if (!parsed) {
    throw new Error("Could not parse agy usage output.");
  }
  return parsed;
}
