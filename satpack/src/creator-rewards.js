import { EventParser } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { bondingCurvePda, canonicalPumpPoolPdaWithQuote, getPumpProgram, getPumpAmmProgram } from "@pump-fun/pump-sdk";
import bs58 from "bs58";
import { WBTC, read } from "./protocol.js";
import snapshot from "./launch-snapshot.json" with { type: "json" };

const checkpoints = new Map();
const programs = new WeakMap();
const eventCpiTag = "e445a52e51cb9a1d";
const commitment = "finalized";

// A trade can emit the same event in its logs and its inner instructions.
// Prefer inner instructions, which also survive Solana's log size limit.
function tradeEvents(tx, program) {
  const events = [];
  for (const group of tx.meta.innerInstructions || []) {
    for (const ix of group.instructions) {
      if (!ix.data || String(ix.programId) !== program.programId.toBase58()) continue;
      const bytes = Buffer.from(bs58.decode(ix.data));
      if (bytes.subarray(0, 8).toString("hex") !== eventCpiTag) continue;
      const event = program.coder.events.decode(bytes.subarray(8).toString("base64"));
      if (event && ["tradeevent", "buyevent", "sellevent"].includes(event.name.toLowerCase())) events.push(event);
    }
  }
  if (events.length) return events;
  const logs = tx.meta.logMessages;
  if (!logs || logs.some(line => /^Log truncated/i.test(line))) throw Error("Incomplete trade receipt.");
  return new EventParser(program.programId, program.coder).parseLogs(logs);
}

export function earnedInReceipt(tx, program, mint, pool) {
  let amount = 0n;
  for (const { name, data } of tradeEvents(tx, program)) {
    const kind = name.toLowerCase();
    if (!pool && kind === "tradeevent" && data.mint.equals(mint) && data.quoteMint.equals(WBTC))
      amount += BigInt(data.creatorFee.toString());
    if (pool && (kind === "buyevent" || kind === "sellevent") && data.pool.equals(pool))
      amount += BigInt(data.coinCreatorFee.toString());
  }
  return amount;
}

function checkpoint(address) {
  if (!checkpoints.has(address)) {
    try {
      const saved = JSON.parse(localStorage.getItem("bitpack.earned.v1." + address));
      if (saved && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(saved.head) && /^\d+$/.test(saved.amount))
        checkpoints.set(address, saved);
    } catch { /* Storage can be disabled. */ }
  }
  const cached = checkpoints.get(address), seed = snapshot.markets[address];
  if (!seed) return cached;
  if (!cached || (seed.slot ?? 0) > (cached.slot ?? 0)) return seed;
  return cached;
}

// web3.js v1 only deserializes legacy/v0 transaction envelopes. The parsed
// RPC receipt also exposes inner instructions for trades using v1 envelopes.
export async function tradeReceipt(connection, signature) {
  const response = await fetch(connection.rpcEndpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [
      signature, { encoding: "jsonParsed", commitment, maxSupportedTransactionVersion: 1 },
    ] }), signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Trade history temporarily unavailable.");
  const { result } = await response.json();
  if (!result?.meta) throw Error("Trade receipt temporarily unavailable.");
  return result;
}

async function pendingSignatures(c, record, address, previous, isPool) {
  const pending = [];
  let before, found = false;
  do {
    const page = await c.getSignaturesForAddress(address, { limit: 200, before }, commitment);
    for (const s of page) {
      if (s.signature === previous?.head) { found = true; break; }
      if (s.slot < record.slot) {
        if (previous || !isPool) throw Error("Missing history checkpoint.");
        found = true; break;
      }
      pending.push(s);
      if (!previous && !isPool && s.signature === record.signature) { found = true; break; }
    }
    before = !found && page.length === 200 ? page.at(-1).signature : null;
  } while (before);
  if (!found) {
    if (previous || !isPool) throw Error("Incomplete market history.");
    const earliest = await c.getFirstAvailableBlock();
    if (earliest > record.slot) throw Error("Archive coverage required.");
  }
  return pending.reverse();
}

async function marketFees(record, mint, address, isPool) {
  const key = address.toBase58();
  const previous = checkpoint(key);
  const ordered = await read(c => pendingSignatures(c, record, address, previous, isPool), true);
  let total = BigInt(previous?.amount || 0);
  for (let i = 0; i < ordered.length; i += 3) {
    const rows = ordered.slice(i, i + 3);
    const fees = await Promise.all(rows.map(s => s.err ? 0n : read(async c => {
      const tx = await tradeReceipt(c, s.signature);
      if (tx.meta.err) return 0n;
      if (!programs.has(c)) programs.set(c, { curve: getPumpProgram(c), pool: getPumpAmmProgram(c) });
      const program = programs.get(c)[isPool ? "pool" : "curve"];
      return earnedInReceipt(tx, program, mint, isPool ? address : null);
    }, true)));
    total += fees.reduce((a, b) => a + b, 0n);
    const saved = { head: rows.at(-1).signature, slot: rows.at(-1).slot, amount: String(total) };
    checkpoints.set(key, saved);
    try { localStorage.setItem("bitpack.earned.v1." + key, JSON.stringify(saved)); } catch { /* In-memory index remains available. */ }
  }
  return total;
}

export async function creatorRewards(record) {
  const mint = new PublicKey(record.mint);
  const curve = await marketFees(record, mint, bondingCurvePda(mint), false);
  const pool = canonicalPumpPoolPdaWithQuote(mint, WBTC);
  if (!record.complete && !await read(c => c.getAccountInfo(pool, commitment))) return curve;
  return curve + await marketFees(record, mint, pool, true);
}
