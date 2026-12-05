import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.cwd();
const entry = resolve(root, "dist-backend/src/smoke.js");
const run = spawnSync(process.execPath, [entry, ...process.argv.slice(2)], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});
if (run.error) {
  console.error(`Could not start smoke entry: ${run.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = run.status ?? 1;
}
