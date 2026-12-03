import { startServer } from "./server.mjs";

startServer().catch((error) => {
  console.error("Review Desk 无法启动。", error.message);
  process.exitCode = 1;
});
