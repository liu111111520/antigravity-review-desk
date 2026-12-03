import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const configDirectory = join(homedir(), ".gemini", "config");
const configPath = join(configDirectory, "config.json");
const id = "review-desk/footer";
const object = (value) => value && typeof value === "object" && !Array.isArray(value);

try {
  const manifest = JSON.parse(await readFile(join(configDirectory, "plugins", "review-desk", "plugin.json"), "utf8"));
  if (manifest.name !== "review-desk") throw new Error("Install Review Desk with agy plugin install first.");

  let config = {};
  try {
    config = JSON.parse((await readFile(configPath, "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (!object(config) || (config.sidecars !== undefined && !object(config.sidecars)) ||
      (config.sidecars?.[id] !== undefined && !object(config.sidecars[id]))) {
    throw new Error("The existing Antigravity config has an invalid sidecars section.");
  }

  config.sidecars ??= {};
  if (config.sidecars[id]?.enabled !== true) {
    config.sidecars[id] = { ...config.sidecars[id], enabled: true };
    await mkdir(configDirectory, { recursive: true });
    const temporary = join(configDirectory, `.review-desk-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(config, null, 2) + "\n", { mode: 0o600, flag: "wx" });
      await rename(temporary, configPath);
    } finally {
      await rm(temporary, { force: true });
    }
  }
  console.log("Review Desk footer enabled. Fully quit Antigravity, then start it using the desktop launch instructions in the README.");
} catch (error) {
  const message = error.code === "ENOENT" ? "Install Review Desk with agy plugin install first." : error.message;
  console.error(`Review Desk setup: ${message}`);
  process.exitCode = 1;
}
