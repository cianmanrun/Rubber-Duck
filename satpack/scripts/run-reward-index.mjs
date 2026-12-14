import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
const dir = await mkdtemp(resolve("node_modules/.bitpack-reward-index-"));
try {
  const bundle = join(dir, "index.cjs");
  await build({
    entryPoints: ["scripts/reward-index.js"],
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["@*", "bn.js"],
    outfile: bundle,
  });
  const run = spawnSync(process.execPath, [bundle, process.argv[2]], {
    stdio: "inherit",
  });
  process.exitCode = run.status ?? 1;
} finally {
  await rm(dir, { recursive: true, force: true });
}
