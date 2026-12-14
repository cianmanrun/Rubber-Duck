import { readFile, writeFile } from "node:fs/promises";
import { ledgerRows, official } from "../src/ledger-receipts.js";

const file = process.argv[2];
const state = JSON.parse(await readFile(file, "utf8"));
if (
  state.mint !== official.mint ||
  state.account !== official.account ||
  !state.head ||
  !Array.isArray(state.rows)
)
  throw Error("Invalid official burn checkpoint");

const endpoints = [
  "https://solana-rpc.publicnode.com",
  "https://solana.api.pocket.network",
  "https://api.mainnet-beta.solana.com",
];
async function rpc(method, params, valid) {
  for (let round = 0; round < 3; round++) {
    for (const url of endpoints) {
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) continue;
        const { result } = await r.json();
        if (valid(result)) return result;
      } catch {
        /* Try the next public mainnet provider. */
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1200 * (round + 1)));
  }
  throw Error(method + " did not return a complete finalized result");
}
const records = new Map(state.rows.map((row) => [row.signature, row]));
let before,
  head,
  reached = false;
while (!reached) {
  const page = await rpc(
    "getSignaturesForAddress",
    [official.account, { limit: 100, before, commitment: "finalized" }],
    (result) => Array.isArray(result) && result.length > 0,
  );
  head ??= page[0].signature;
  const stop = page.findIndex((row) => row.signature === state.head);
  const pending = stop < 0 ? page : page.slice(0, stop);
  for (let i = 0; i < pending.length; i += 3) {
    await Promise.all(
      pending
        .slice(i, i + 3)
        .filter((row) => !row.err)
        .map(async (row) => {
          const tx = await rpc(
            "getTransaction",
            [
              row.signature,
              {
                encoding: "jsonParsed",
                commitment: "finalized",
                maxSupportedTransactionVersion: 1,
              },
            ],
            (t) =>
              t?.transaction?.signatures?.[0] === row.signature &&
              t.slot === row.slot &&
              t.meta &&
              (Array.isArray(t.meta.innerInstructions) ||
                (t.meta.logMessages &&
                  !t.meta.logMessages.some((line) =>
                    /invoke \[[2-9]/.test(line),
                  ))),
          );
          for (const burn of ledgerRows(tx, official.account, official.creator))
            records.set(row.signature, burn);
        }),
    );
  }
  reached = stop >= 0;
  if (!reached && (page.length < 100 || page.at(-1).signature === before))
    throw Error("History gap: keeping the last verified checkpoint");
  before = page.at(-1).signature;
}
if (state.head !== head) {
  const rows = [...records.values()].sort(
    (a, b) => b.slot - a.slot || a.signature.localeCompare(b.signature),
  );
  await writeFile(
    file,
    JSON.stringify({ ...state, head, rows }, null, 2) + "\n",
  );
}
console.log(records.size + " finalized creator burn receipts.");
