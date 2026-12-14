import bs58 from "bs58";
import { setTimeout as sleep } from "node:timers/promises";
import { selectPair } from "../src/market-pair.js";

const args = process.argv.slice(2);
const verification = args[0] === "--verification";
if (verification) args.shift();
const testMint = args[0] === "--test";
if (testMint) args.shift();
const editingHandle = args[0] === "--x";
if (editingHandle) args.shift();
if (testMint && editingHandle) throw Error("Use --test with a mint address.");
const [input] = args;
if (editingHandle && (args.length !== 1 || (input !== "TBA" && !/^@?[A-Za-z0-9_]{1,15}$/.test(input))))
  throw Error("Supply an X handle or TBA.");
if (!editingHandle && (args.length !== 1 || (input !== "TBA" &&
    (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input) || bs58.decode(input).length !== 32))))
  throw Error("Supply a 32-byte Solana mint address or TBA.");
const mint = input === "TBA" ? null : input;
const published = Boolean(mint) && !testMint;
const origin = "https://yjgyrgnupehlofuiuzfb.supabase.co";
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key || process.env.SUPABASE_URL?.replace(/\/$/, "") !== origin)
  throw Error("Run with the BitPack operator project's Vercel development environment.");
const endpoint = origin + "/rest/v1/bitpack_project?id=eq." +
  (verification ? "verification" : "official");
const headers = { apikey: key, "Content-Type": "application/json", Prefer: "return=representation" };
if (!key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + key;

async function store(method, revision, fields) {
  const response = await fetch(endpoint + (revision ? "&revision=eq." + revision : ""), {
    method, headers, body: fields ? JSON.stringify(fields) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Configuration store returned HTTP " + response.status);
  return (await response.json())[0];
}

async function fetchMarket() {
  if (!mint) return null;
  const res = await fetch("https://api.dexscreener.com/token-pairs/v1/solana/" + mint, {
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return null;
  const pair = selectPair(await res.json(), mint, true);
  if (!pair) return null;
  const { pairAddress, baseToken, quoteToken, marketCap, priceUsd, liquidity, volume } = pair;
  return { pairAddress, baseToken, quoteToken, marketCap, priceUsd, liquidity, volume, observedAt: Date.now() };
}

const pendingMarket = editingHandle ? null : fetchMarket().catch(() => null);
const current = await store("GET");
if (!current) throw Error("Configuration row is missing.");
if (editingHandle) {
  const handle = input === "TBA" ? null : input.replace(/^@/, "");
  if (current.x_handle !== handle && !await store("PATCH", current.revision, { x_handle: handle }))
    throw Error("A newer update was published. Re-read before retrying.");
  console.log("Published X handle:", input);
  process.exit(0);
}
// Publish the address even if the market indexer is slow or has no pair yet.
const market = current.mint === mint ? await pendingMarket :
  await Promise.race([pendingMarket, sleep(120, null)]);
if (current.mint === mint && current.mint_published === published && !market) {
  console.log("Already published:", input);
} else {
  const written = await store("PATCH", current.revision, { mint, market, mint_published: published });
  if (!written) throw Error("A newer update was published. Re-read before retrying.");
  console.log("Published", written.id, input, "revision", written.revision);
  if (mint && !market) {
    const late = await pendingMarket;
    if (late) await store("PATCH", written.revision, { market: late });
  }
}
