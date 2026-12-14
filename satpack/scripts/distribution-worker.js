import { publishStatus } from "./distribution-status.js";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawnSync } from "node:child_process";
import { Connection, PublicKey } from "@solana/web3.js";
import { feeSharingConfigPda, creatorVaultPda, bondingCurvePda, canonicalPumpPoolPdaWithQuote } from "@pump-fun/pump-sdk";
import { coinCreatorVaultAuthorityPda } from "@pump-fun/pump-sdk/swap";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { WBTC, INDEX, board, distribute, quoteAccount, read } from "../src/protocol.js";
import { readVaultRewards } from "../src/vault-rewards.js";
import people from "../public/people.json";
import seed from "../src/launch-snapshot.json";

const payer = new PublicKey("Ew8ncHzxtNgtp64jgoDMpGsthGk8ffg9NrQaoyDGJt6x");
const dir = path.join(process.env.LOCALAPPDATA, "BitPack", "DistributionService");
const python = process.env.BITPACK_PYTHON || JSON.parse(fs.readFileSync(path.join(dir, "runtime.json"))).python;
const journal = path.join(dir, "distribution-state.json");
const ledger = fs.existsSync(journal) ? JSON.parse(fs.readFileSync(journal)) : { open: {}, receipts: [] };
const save = () => { fs.writeFileSync(journal + ".tmp", JSON.stringify(ledger)); fs.renameSync(journal + ".tmp", journal); };
const logFile = path.join(dir, "distribution.log");
function log(...fields) {
  const line = [new Date().toISOString(), ...fields].join(" ");
  if (fs.existsSync(logFile) && fs.statSync(logFile).size > 2000000) fs.renameSync(logFile, logFile + ".1");
  fs.appendFileSync(logFile, line + "\n");
  console.log(line);
}
const records = new Map(seed.records.map(r => [r.mint, r]));
const ws = new Connection("https://solana-rpc.publicnode.com", "confirmed");
const watched = new Set(), retryAfter = new Map(), failures = new Map();
let discoverAt = 0, running = false, dirty = false, timer, nextStatus = 0;
let lastDiscovery, lastNotification, latestStates;
const isOnce = process.argv.includes("--once");
const dry = process.argv.includes("--check");
const ata = owner => getAssociatedTokenAddressSync(WBTC, owner, true);
const isLive = !isOnce && !dry;
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null } });

function wake() {
  if (!isLive) return;
  dirty = true;
  if (!running && !timer) timer = setTimeout(() => { timer = null; tick(); }, 150);
}
function watch(record) {
  if (!isLive || watched.has(record.mint)) return;
  const mint = new PublicKey(record.mint), config = feeSharingConfigPda(mint);
  for (const key of [bondingCurvePda(mint), canonicalPumpPoolPdaWithQuote(mint, WBTC),
    ata(creatorVaultPda(config)), ata(coinCreatorVaultAuthorityPda(config))]) ws.onAccountChange(key, () => {
      lastNotification = new Date().toISOString(); wake();
    }, "confirmed");
  watched.add(record.mint);
}
async function discover() {
  let cursor;
  do {
    const page = await board(people, cursor);
    for (const record of page.records) { records.set(record.mint, record); watch(record); }
    cursor = page.next;
  } while (cursor);
  lastDiscovery = new Date().toISOString();
}
async function reconcile(mint, pending) {
  const status = await read(async c => (await c.getSignatureStatuses([pending.signature], { searchTransactionHistory: true })).value[0], true);
  if (!status && await read(c => c.getBlockHeight("finalized"), true) <= pending.expires) return;
  if (status && status.confirmationStatus !== "finalized") return;
  if (status && !status.err) {
    const tx = await read(async c => {
      const r = await c.getParsedTransaction(pending.signature, { commitment: "finalized", maxSupportedTransactionVersion: 0 });
      if (!r?.meta || r.meta.err) throw Error("Finalized receipt unavailable");
      return r;
    }, true);
    const ix = tx.transaction.message.accountKeys.findIndex(k => k.pubkey.toBase58() === pending.destination);
    const amount = rows => BigInt(rows.find(b => b.accountIndex === ix && b.mint === WBTC.toBase58())?.uiTokenAmount.amount ?? "0");
    const credit = amount(tx.meta.postTokenBalances) - amount(tx.meta.preTokenBalances);
    ledger.receipts.push({ ...pending, mint, slot: tx.slot, received: String(credit), fee: tx.meta.fee });
    log("finalized", mint, pending.signature, "WBTC base units received", String(credit));
    failures.delete(mint);
  } else { failures.set(mint, "expired"); log("expired or failed", mint, pending.signature); }
  delete ledger.open[mint]; save();
}

async function pay(record) {
  const destination = quoteAccount(record.id);
  const provider = { publicKey: payer, async signTransaction(tx) {
    const result = await read(async c => {
      const pre = await c.getAccountInfo(destination, "confirmed");
      const sim = await c.simulateTransaction(tx, { sigVerify: false, commitment: "confirmed", accounts: { encoding: "base64", addresses: [destination.toBase58()] } });
      if (sim.value.err) throw Error("Distribution simulation failed: " + JSON.stringify(sim.value.err));
      const post = sim.value.accounts?.[0];
      return post && Buffer.from(post.data[0], "base64").readBigUInt64LE(64) > (pre?.data.readBigUInt64LE(64) ?? 0n);
    }, true);
    if (!result) throw Error("No WBTC credit in simulation");
    const signed = spawnSync(python, [path.join(dir, "sign-distribution.py")], {
      input: JSON.stringify({ mint: record.mint, id: record.id, message: Buffer.from(tx.message.serialize()).toString("base64") }),
      encoding: "utf8", windowsHide: true, timeout: 12000,
    });
    if (signed.status !== 0) throw Error("Distribution signer rejected: " + (signed.stderr || "").slice(-250));
    tx.addSignature(payer, Buffer.from(signed.stdout.trim(), "base64"));
    return tx;
  }};
  await distribute(record.signature, people, provider, (signature, expires) => {
    ledger.open[record.mint] = { signature, expires, destination: destination.toBase58() };
    save(); log("submitted", record.symbol, signature);
    if (isLive && latestStates) {
      latestStates[record.mint] = {state: "sent", signature};
      publishStatus(latestStates, new Date().toISOString()).catch(error => log("status publication", error.message));
    }
  });
}

async function tick() {
  if (running) return;
  running = true; dirty = false;
  try {
    for (const [mint, tx] of Object.entries(ledger.open)) await reconcile(mint, tx);
    const list = [...records.values()], recipients = people.filter(p => list.some(r => r.id === p.id));
    const amounts = await readVaultRewards(recipients, list, seed.officialMint, "confirmed");
    const active = new Set(Object.values(amounts).flatMap(a => a.sources.map(s => s.mint)));
    if (isLive) {
      const states = {};
      for (const record of list) {
        const mint = record.mint, tx = ledger.open[mint];
        if (!active.has(mint) && !tx) failures.delete(mint);
        states[mint] = tx ? {state: "sent", signature: tx.signature} :
          failures.has(mint) ? {state: "retry", reason: failures.get(mint)} :
          {state: active.has(mint) ? "pending" : "idle"};
      }
      latestStates = states;
      publishStatus(states, new Date().toISOString()).catch(error => log("status publication", error.message));
    }
    if (isLive && Date.now() >= nextStatus) {
      const statusFile = path.join(dir, "monitor-status.json");
      fs.writeFileSync(statusFile + ".tmp", JSON.stringify({ checked: new Date().toISOString(), tracked: watched.size, pending: active.size, lastDiscovery, lastNotification }));
      fs.renameSync(statusFile + ".tmp", statusFile);
      nextStatus = Date.now() + 10000;
    }
    if (dry) log("pending mints", [...active].join(","));
    for (const mint of active) {
      if (dry || ledger.open[mint] || Date.now() < (retryAfter.get(mint) || 0)) continue;
      try { await pay(records.get(mint)); }
      catch (error) { failures.set(mint, /No WBTC credit/.test(error.message) ? "credit" : "attempt"); retryAfter.set(mint, Date.now() + 15000); log("retry", mint, error.message); }
    }
  } catch (error) { log("read retry", error.message); if (!isLive) process.exitCode = 1; }
  finally { running = false; if (dirty) wake(); }
}
async function main() {
  const lock = net.createServer(socket => socket.end());
  await new Promise((resolve, reject) => lock.once("error", reject).listen(41376, "127.0.0.1", resolve));
  if (!isLive) { try { await tick(); } finally { lock.close(); } return; }
  for (const record of records.values()) watch(record);
  ws.onLogs(INDEX, () => { discoverAt = 0; wake(); }, "confirmed");
  let indexing = false;
  async function index() {
    if (indexing || Date.now() < discoverAt) return;
    indexing = true; discoverAt = Date.now() + 60000;
    try { await discover(); wake(); } catch (error) { discoverAt = Date.now() + 10000; log("index retry", error.message); }
    finally { indexing = false; }
  }
  setInterval(wake, 4000); setInterval(index, 1500);
  log("watching mainnet", payer.toBase58()); wake(); index();
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
