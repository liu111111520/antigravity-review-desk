import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const plugin = fileURLToPath(new URL("../plugin/", import.meta.url));
const archive = new URL("../review-desk.zip", import.meta.url);
const required = [
  "plugin.json", "mcp_config.json", "hooks.json", "sidecars/footer/sidecar.json",
  "skills/review-desk-auto-review/SKILL.md", "dist/server.mjs", "dist/panel.html",
  "dist/footer.mjs", "dist/footer-widget.js", "dist/hook.mjs", "dist/THIRD-PARTY-NOTICES.txt",
  "install.mjs", "enable-footer.mjs",
];

async function collect(directory, prefix = "") {
  const files = {};
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, "en"));
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const relative = posix.join(prefix, entry.name);
    const path = join(directory, entry.name);
    if (entry.isDirectory()) Object.assign(files, await collect(path, relative));
    else if (entry.isFile()) files[relative] = await readFile(path);
    else throw new Error(`Unsupported release entry: ${relative}`);
  }
  return files;
}

const files = await collect(plugin);
files.LICENSE = await readFile(new URL("../LICENSE", import.meta.url));
const missing = required.filter((file) => !files[file]);
if (missing.length) throw new Error(`Missing release files: ${missing.join(", ")}`);
const manifest = JSON.parse(files["plugin.json"]);
const source = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
if (manifest.version !== source.version) throw new Error("Package and plugin versions must match.");
const bytes = zipSync(files, { level: 9, mtime: new Date(2026, 0, 1) });
const hash = createHash("sha256").update(bytes).digest("hex");
await Promise.all([
  writeFile(archive, bytes),
  writeFile(new URL("../review-desk.zip.sha256", import.meta.url), `${hash}  review-desk.zip\n`),
]);
console.log(`Packaged Review Desk ${manifest.version} (${bytes.byteLength} bytes)`);
