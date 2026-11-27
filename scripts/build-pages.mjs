import { copyFile, cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = fileURLToPath(new URL("../tmp/pages/", import.meta.url));

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(`${root}site`, out, { recursive: true });
await copyFile(
  `${root}cloudflare/_worker.js`,
  `${out}/_worker.js`,
);

console.log(`Cloudflare Pages 输出目录: ${out}`);
