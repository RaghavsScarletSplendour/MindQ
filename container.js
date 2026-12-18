// Empty mounted volumes are usually owned by root. Drop privileges before opening any listener.
import { chownSync } from "node:fs";
if (process.getuid() === 0) {
  chownSync("/data", 1000, 1000);
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
if (!process.env.PUBLIC_ORIGIN)
  throw Error("Set PUBLIC_ORIGIN before starting hosted MindQ");
await import("./server.js");
