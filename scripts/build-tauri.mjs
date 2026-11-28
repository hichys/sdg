import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const standalone = join(root, ".next", "standalone");
const resourceNext = join(root, "src-tauri", "resources", "next");
const frontend = join(root, ".tauri-frontend");

process.env.TAURI = "1";

const build = spawnSync("npx", ["next", "build"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
  shell: true,
});

if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

if (!existsSync(standalone)) {
  console.error("Missing .next/standalone — is output: 'standalone' enabled for TAURI=1?");
  process.exit(1);
}

rmSync(resourceNext, { recursive: true, force: true });
mkdirSync(resourceNext, { recursive: true });
cpSync(standalone, resourceNext, { recursive: true });

const staticSrc = join(root, ".next", "static");
const staticDest = join(resourceNext, ".next", "static");
if (existsSync(staticSrc)) {
  mkdirSync(dirname(staticDest), { recursive: true });
  cpSync(staticSrc, staticDest, { recursive: true });
}

const publicSrc = join(root, "public");
if (existsSync(publicSrc)) {
  cpSync(publicSrc, join(resourceNext, "public"), { recursive: true });
}

mkdirSync(frontend, { recursive: true });
writeFileSync(
  join(frontend, "index.html"),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>LYD SDG Rates</title>
  </head>
  <body style="margin:0;background:#0f1419;color:#e7ecf1;font-family:Segoe UI,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh">
    <p>Starting local server…</p>
  </body>
</html>
`,
);

console.log("Tauri Next standalone prepared at src-tauri/resources/next");
