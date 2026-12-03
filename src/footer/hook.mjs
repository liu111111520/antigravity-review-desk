import { handlePreInvocation } from "./hook-core.mjs";

const MAX_STDIN_BYTES = 256 * 1024;

async function readStdin() {
  const chunks = [];
  let total = 0;
  for await (const chunk of process.stdin) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_STDIN_BYTES) {
      throw new Error("Hook stdin exceeded limit");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

try {
  const raw = await readStdin();
  const payload = raw.trim() ? JSON.parse(raw) : null;
  const output = await handlePreInvocation(payload);
  process.stdout.write(JSON.stringify(output ?? {}));
} catch {
  process.stdout.write("{}");
}
