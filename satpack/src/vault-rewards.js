import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID, unpackAccount } from "@solana/spl-token";
import { bondingCurvePda, canonicalPumpPoolPdaWithQuote, creatorVaultPda, feeSharingConfigPda, PUMP_PROGRAM_ID, PUMP_SDK } from "@pump-fun/pump-sdk";
import { coinCreatorVaultAuthorityPda, PUMP_AMM_PROGRAM_ID, PUMP_AMM_SDK } from "@pump-fun/pump-sdk/swap";
import { read, vault, WBTC } from "./protocol.js";

const feeAccount = owner => getAssociatedTokenAddressSync(WBTC, owner, true, TOKEN_PROGRAM_ID);

function amountAt(accounts, owner) {
  const key = feeAccount(owner), account = accounts.get(key.toBase58());
  if (!account) return 0n;
  const token = unpackAccount(key, account, TOKEN_PROGRAM_ID);
  if (!token.owner.equals(owner) || !token.mint.equals(WBTC)) throw Error("Unexpected WBTC account");
  return token.amount;
}

export async function readVaultRewards(people, records, officialMint, commitment = "finalized") {
  const owners = new Map(people.map(p => [p.id, vault(p.id)]));
  const keys = [...owners.values()].map(feeAccount);
  const launches = [];
  const seen = new Set();
  for (const r of records) {
    if (!owners.has(r.id) || r.mint === officialMint || seen.has(r.mint)) continue;
    seen.add(r.mint);
    const mint = new PublicKey(r.mint), config = feeSharingConfigPda(mint);
    const curve = bondingCurvePda(mint), pool = canonicalPumpPoolPdaWithQuote(mint, WBTC);
    const pumpOwner = creatorVaultPda(config), swapOwner = coinCreatorVaultAuthorityPda(config);
    launches.push({ id: r.id, name: r.name, mint, config, curve, pool, pumpOwner, swapOwner });
    keys.push(curve, pool, feeAccount(pumpOwner), feeAccount(swapOwner));
  }
  // A distribution moves fees between these accounts atomically. Read one
  // finalized slot throughout so money in flight cannot be counted twice.
  const accounts = await read(async c => {
    const requests = [];
    for (let i = 0; i < keys.length; i += 100)
      requests.push(c.getMultipleAccountsInfoAndContext(keys.slice(i, i + 100), commitment));
    const batches = await Promise.all(requests);
    if (batches.some(r => r.context.slot !== batches[0].context.slot)) throw Error("Retry at a consistent slot");
    const values = batches.flatMap(r => r.value);
    return new Map(keys.map((key, i) => [key.toBase58(), values[i]]));
  }, true);
  const sourcesById = new Map();
  for (const { id, name, mint, config, curve, pool, pumpOwner, swapOwner } of launches) {
    const curveAccount = accounts.get(curve.toBase58());
    if (!curveAccount?.owner.equals(PUMP_PROGRAM_ID)) throw Error("Curve unavailable");
    const curveState = PUMP_SDK.decodeBondingCurveNullable(curveAccount);
    if (!curveState?.quoteMint.equals(WBTC) || !curveState.creator.equals(config)) throw Error("Unexpected curve allocation");
    const sources = sourcesById.get(id) ?? [];
    sourcesById.set(id, sources);
    function add(label, address, amount) {
      if (amount > 0n) sources.push({ mint: mint.toBase58(), name, label, address: address.toBase58(), amount: String(amount) });
    }
    add("Bonding curve", feeAccount(curve), BigInt(curveState.creatorFee.toString()));
    add("Pump creator fee account", feeAccount(pumpOwner), amountAt(accounts, pumpOwner));
    add("PumpSwap creator fee account", feeAccount(swapOwner), amountAt(accounts, swapOwner));
    const poolAccount = accounts.get(pool.toBase58());
    if (poolAccount) {
      if (!poolAccount.owner.equals(PUMP_AMM_PROGRAM_ID)) throw Error("Unexpected pool");
      const state = PUMP_AMM_SDK.decodePool(poolAccount);
      if (!state.quoteMint.equals(WBTC) || !state.baseMint.equals(mint)) throw Error("Unexpected pool mint");
      if (state.coinCreator.equals(config)) add("PumpSwap pool", state.poolQuoteTokenAccount, BigInt(state.creatorFees.toString()));
    }
  }
  return Object.fromEntries(Array.from(owners, ([id, owner]) => {
    const sources = sourcesById.get(id) ?? [];
    const pending = sources.reduce((sum, source) => sum + BigInt(source.amount), 0n);
    return [feeAccount(owner).toBase58(), { held: String(amountAt(accounts, owner)), pending: String(pending), sources }];
  }));
}
