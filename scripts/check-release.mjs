import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, posix } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { unzipSync } from "fflate";

const input = await readFile(new URL("../review-desk.zip", import.meta.url));
const files = unzipSync(input);
const temp = await realpath(tmpdir());
const directory = await mkdtemp(join(temp, "review desk release 测试-"));
try {
  for (const [name, bytes] of Object.entries(files)) {
    if (posix.isAbsolute(name) || name.includes("\\") || name.includes(":") ||
        name.split("/").some((part) => !part || part === ".." || part === "." || part === "node_modules")) {
      throw new Error(`Unexpected path in the release: ${name}`);
    }
    const target = join(directory, name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }

  const statePath = join(directory, "test-state.json");
  const env = { ...process.env, REVIEW_DESK_STATE_PATH: statePath };
  await writeFile(statePath, JSON.stringify({ enabled: true, language: "en", provider: "claude" }));
  const hook = join(directory, "dist", "hook.mjs");
  const runHook = () => {
    const child = spawnSync(process.execPath, [hook], {
      cwd: directory, env, encoding: "utf8", timeout: 10_000,
      input: JSON.stringify({ conversationId: "release-test", lastUserInput: "Check the sample.", invocationNum: 0 }),
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout);
  };
  assert.match(runHook().injectSteps[0].systemMessage.systemMessage, /claude-sonnet-5-5-medium/);
  assert.deepEqual(runHook(), {});

  const client = new Client({ name: "release-smoke-test", version: "1.0.0" });
  const server = new StdioClientTransport({
    command: process.execPath,
    args: [join(directory, "dist", "server.mjs")],
    cwd: directory,
    env,
  });
  try {
    await client.connect(server);
    const { tools } = await client.listTools();
    const main = tools.find((tool) => tool.name === "review_desk");
    assert.ok(main && tools.some((tool) => tool.name === "review_desk_settings"));
    const resource = await client.readResource({ uri: main._meta.ui.resourceUri });
    assert.match(resource.contents[0].text, /Review Desk/);
  } finally {
    await client.close();
  }
  console.log("Unpacked release: self-contained Hook and MCP App passed.");
} finally {
  if (dirname(directory) === temp && basename(directory).startsWith("review desk release 测试-")) {
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}
