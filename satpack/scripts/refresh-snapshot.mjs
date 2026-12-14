import { build } from "esbuild";
import { createRequire } from "node:module";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { readProjectRow } from "../src/live-config.js";

// Run from satpack. Replace the snapshot only after a complete mainnet read.
const file = "src/launch-snapshot.json";
const previous = JSON.parse(await readFile(file, "utf8"));
const markets = { ...previous.markets };
const prefix = "bitpack.earned.v1.";
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: key => JSON.stringify(markets[key.slice(prefix.length)] ?? null),
  setItem: (key, value) => { markets[key.slice(prefix.length)] = JSON.parse(value); },
}});
const dir = await mkdtemp(path.resolve("node_modules/.bitpack-snapshot-"));
try {
  const bundle = path.join(dir, "index.cjs");
  await build({ stdin: { contents: 'export {board} from "./src/protocol.js"; export {readVaultRewards} from "./src/vault-rewards.js"; export {creatorRewards} from "./src/creator-rewards.js"; export {liveMarket} from "./src/market.js"; export {vaultClaimHistory} from "./src/vault-claims.js";',
    resolveDir: process.cwd() }, outfile: bundle, platform: "node", format: "cjs", bundle: true, external: ["@*", "bn.js"] });
  const api = createRequire(import.meta.url)(bundle);
  const people = JSON.parse(await readFile("public/people.json", "utf8"));
  const byMint = new Map();
  let cursor;
  do {
    const page = await api.board(people, cursor);
    for (const record of page.records) byMint.set(record.mint, record);
    cursor = page.next;
  } while (cursor);
  if (previous.records.some(record => !byMint.has(record.mint)))
    throw Error("Incomplete launch index. Keeping the last verified snapshot.");
  const records = [];
  for (const record of byMint.values()) {
    const earned = String(await api.creatorRewards(record));
    const market = await api.liveMarket(record.mint);
    records.push({ ...record, earned, market });
  }
  const project = await readProjectRow();
  if (project?.id !== "official" || !Object.hasOwn(project, "mint")) throw Error("Missing official mint configuration");
  const recipients = people.filter(person => person.id);
  const [vaultRewards, vaultClaims] = await Promise.all([
    api.readVaultRewards(recipients, records, project.mint), api.vaultClaimHistory(recipients, previous.vaultClaims),
  ]);
  await writeFile(file, JSON.stringify({ asOf: new Date().toISOString(), officialMint: project.mint, records, markets, vaultRewards, vaultClaims }, null, 2) + "\n");
  console.log("Checkpointed", records.length, "verified launches.");
} finally {
  await rm(dir, {recursive: true, force: true});
}
