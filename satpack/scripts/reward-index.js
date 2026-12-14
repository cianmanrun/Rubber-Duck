import { readFile, writeFile } from "node:fs/promises";
import { board, read, quoteAccount, vault } from "../src/protocol.js";
import { scanSince } from "../src/finalized-history.js";
import { scanProjectTransfers } from "../src/project-transfers.js";
import { official } from "../src/official-token.js";
import {
  royaltyBalance,
  royaltyInReceipt,
  feeVault,
} from "./official-royalties.js";
import snapshot from "../src/launch-snapshot.json";
import people from "../public/people.json";
async function main() {
  const file = process.argv[2];
  const index = JSON.parse(await readFile(file, "utf8"));
  if (index.version !== 1 || index.official.mint !== official.mint)
    throw Error("Wrong checkpoint");
  const errors = [];
  async function royalties() {
    const old = index.official;
    const { slot, time, pending } = await royaltyBalance();
    if (slot <= old.slot) return;
    const rows = new Map(old.rows.map((r) => [r.signature, r]));
    const head = await scanSince(
      feeVault,
      old.head,
      (tx) => {
        const raw = royaltyInReceipt(tx);
        if (raw > 0n) {
          const signature = tx.transaction.signatures[0];
          rows.set(signature, {
            signature,
            slot: tx.slot,
            time: tx.blockTime,
            raw: String(raw),
            kind: "distribution",
          });
        }
      },
      undefined,
      slot,
    );
    index.official = {
      mint: official.mint,
      slot,
      time,
      head,
      pending,
      rows: [...rows.values()].sort((a, b) => b.slot - a.slot),
    };
  }
  async function weekly() {
    const old = index.weekly;
    const slot = await read((c) => c.getSlot("finalized"), true);
    if (slot <= old.slot) return;
    const time = await read((c) => c.getBlockTime(slot), true);
    if (!Number.isSafeInteger(time))
      throw Error("Missing finalized block time");
    const start = time - 7 * 86400;
    const launches = new Map(
      snapshot.records
        .filter((r) => r.slot <= slot && r.mint !== official.mint)
        .map((r) => [r.mint, r]),
    );
    for (const [mint, p] of Object.entries(old.projects))
      if (p.launch) launches.set(mint, { mint, ...p.launch });
    let before;
    do {
      const page = await board(people, before);
      for (const r of page.records)
        if (r.slot <= slot && r.mint !== official.mint) launches.set(r.mint, r);
      before = page.next;
    } while (before);
    if (Object.keys(old.projects).some((m) => !launches.has(m)))
      throw Error("Launch history incomplete");
    const projects = {};
    const list = [...launches.values()];
    for (let i = 0; i < list.length; i += 2)
      await Promise.all(
        list.slice(i, i + 2).map(async (r) => {
          const previous = old.projects[r.mint];
          const events = new Map(
            (previous?.events || [])
              .filter((e) => e.time >= start)
              .map((e) => [e.signature, e]),
          );
          const head = await scanProjectTransfers(
            r,
            quoteAccount(r.id).toBase58(),
            vault(r.id).toBase58(),
            previous?.head,
            (row) => {
              if (!Number.isSafeInteger(row.time))
                throw Error("Receipt time missing");
              if (row.time >= start && row.time <= time)
                events.set(row.signature, {
                  signature: row.signature,
                  time: row.time,
                  raw: row.raw,
                });
            },
            () => true,
            slot,
          );
          projects[r.mint] = {
            launch: { id: r.id, signature: r.signature, slot: r.slot, ...(r.direction ? { direction: r.direction } : {}) },
            head,
            events: [...events.values()].sort((a, b) => b.time - a.time),
          };
        }),
      );
    index.weekly = { slot, time, projects };
  }
  for (const task of [royalties, weekly]) {
    try {
      await task();
    } catch (err) {
      console.error(task.name, err.message);
      errors.push(task.name);
    }
  }
  await writeFile(file, JSON.stringify(index, null, 2) + "\n");
  console.log(
    "SOL payout receipts",
    index.official.rows.length,
    "ranked community launches",
    Object.keys(index.weekly.projects).length,
  );
  if (errors.length) process.exitCode = 2;
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
