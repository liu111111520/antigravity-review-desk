import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("./", import.meta.url));
const agy = process.platform === "win32" ? "agy.exe" : "agy";

function run(command, args, failure) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error?.code === "ENOENT") {
    throw new Error("Install the official Antigravity CLI and make sure agy is on PATH.");
  }
  if (result.error || result.status !== 0) throw new Error(failure);
}

try {
  run(agy, ["plugin", "install", directory], "Antigravity could not install Review Desk. See the CLI output above.");
  run(process.execPath, [fileURLToPath(new URL("./enable-footer.mjs", import.meta.url))],
    "Review Desk was installed, but its footer could not be enabled. Resolve the setup error and rerun this installer.");
} catch (error) {
  console.error(`Review Desk installer: ${error.message}`);
  process.exitCode = 1;
}
