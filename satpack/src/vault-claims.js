import bs58 from "bs58";
import { PUMP_SDK, PUMP_FEE_PROGRAM_ID } from "@pump-fun/pump-sdk";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { WBTC, vault, quoteAccount, read } from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";

// Pump Fees IDL: claim_social_fee_pda_v2.
const claimTag = "114df0863abc3595";

export function claimTransfers(tx, owner, ata) {
  if (!tx?.meta || tx.meta.err) return [];
  const payouts = [];
  const groups = tx.meta.innerInstructions ?? [];
  function matches(ix, children) {
    if (String(ix?.programId) !== PUMP_FEE_PROGRAM_ID.toBase58() || !ix.data) return false;
    const accounts = ix.accounts?.map(String) ?? [];
    if (accounts[1] !== owner || accounts[2] !== WBTC.toBase58() || accounts[3] !== ata ||
        Buffer.from(bs58.decode(ix.data)).subarray(0, 8).toString("hex") !== claimTag) return false;
    for (const transfer of children) {
      if (String(transfer.programId) !== TOKEN_PROGRAM_ID.toBase58() ||
          !["transfer", "transferChecked"].includes(transfer.parsed?.type)) continue;
      const info = transfer.parsed.info;
      const raw = BigInt(info.amount ?? info.tokenAmount?.amount ?? 0);
      if (info.source === ata && info.destination === accounts[4] && info.authority === owner && raw > 0n)
        payouts.push({ destination: info.destination, raw });
    }
  }
  for (const { index, instructions } of groups) {
    matches(tx.transaction.message.instructions[index], instructions);
    for (let i = 0; i < instructions.length; i++) {
      const ix = instructions[i];
      if (!ix.stackHeight || String(ix.programId) !== PUMP_FEE_PROGRAM_ID.toBase58()) continue;
      let end = i + 1;
      while (end < instructions.length && instructions[end].stackHeight > ix.stackHeight) end++;
      matches(ix, instructions.slice(i + 1, end));
    }
  }
  return payouts;
}

export function paidClaim(tx, owner, ata) {
  return claimTransfers(tx, owner, ata).length > 0;
}

async function findClaim(id) {
  const owner = vault(id).toBase58(), account = quoteAccount(id);
  for (let before; ;) {
    const page = await read(c => c.getSignaturesForAddress(account, { before, limit: 100 }, "finalized"), true);
    for (const item of page) {
      if (item.err) continue;
      const tx = await read(c => tradeReceipt(c, item.signature), true);
      if (paidClaim(tx, owner, account.toBase58())) return item.signature;
    }
    if (page.length < 100) return null;
    before = page.at(-1).signature;
  }
}

export async function vaultClaimHistory(people, previous = {}) {
  const history = { ...previous };
  const unchecked = people.filter(p => !history[p.id]?.signature);
  if (!unchecked.length) return history;
  // Refresh negative results when Pump's claim counters change. A claim in
  // another currency triggers a scan but never qualifies as a WBTC claim.
  const accounts = await read(c => c.getMultipleAccountsInfo(unchecked.map(p => vault(p.id)), "finalized"), true);
  for (let i = 0; i < accounts.length; i++) {
    const id = unchecked[i].id, account = accounts[i];
    if (!account) { history[id] = { state: "uninitialized" }; continue; }
    if (!account.owner.equals(PUMP_FEE_PROGRAM_ID)) continue;
    const state = PUMP_SDK.decodeSocialFeePda(account);
    const key = [state.totalClaimed, state.totalStableClaimed, state.lastClaimed].join("/");
    if (history[id]?.state === key) continue;
    try {
      const signature = await findClaim(id);
      history[id] = signature ? { signature } : { state: key };
    } catch {
      delete history[id]; // Unknown until a successful historical read.
    }
  }
  return history;
}
