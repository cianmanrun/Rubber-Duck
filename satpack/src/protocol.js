import {
  PublicKey,
  Keypair,
  Connection,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  SystemProgram,
  ComputeBudgetProgram,
  AddressLookupTableProgram,
  AddressLookupTableAccount,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  ACCOUNT_SIZE,
  getAssociatedTokenAddressSync,
  unpackAccount,
  createAssociatedTokenAccountIdempotentInstruction,
} from "@solana/spl-token";
import {
  OnlinePumpSdk,
  PUMP_SDK,
  PUMP_PROGRAM_ID,
  PUMP_FEE_PROGRAM_ID,
  socialFeePda,
  Platform,
  creatorVaultPda,
  feeSharingConfigPda,
  bondingCurvePda,
  canonicalPumpPoolPdaWithQuote,
  isSharingConfigEditable,
  newBondingCurve,
  getBuyV3TokenAmountFromQuoteAmount,
} from "@pump-fun/pump-sdk";
import BN from "bn.js";
import { CREATOR_FEE_BPS, creatorFeePercent } from "./amounts.js";
export const WBTC = new PublicKey(
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
);
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
import { directionTag, recordedDirection } from "./directions.js";
const launchMemo = "BitPack/v1";
// The existing index also contains receipts created before the rename.
const receiptPrefixes = [launchMemo + "|", "SatPack/v1|"];
export const INDEX = PublicKey.findProgramAddressSync(
  [Buffer.from("satpack-launch-board-v1")],
  MEMO,
)[0];
const endpoints = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet-beta.solana.com",
  "https://api.mainnet.solana.com",
];
const chain = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const connections = endpoints.map(
  (u) =>
    new Connection(u, {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(12000) }),
    }),
);
const archive = new Connection("https://solana.api.pocket.network", {
  commitment: "finalized", disableRetryOnRateLimit: true,
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) }),
});
export async function read(fn, archiveFirst = false) {
  let cause;
  for (const c of archiveFirst ? [archive, ...connections] : [...connections, archive]) {
    try {
      return await fn(c);
    } catch (e) {
      cause = e;
    }
  }
  throw cause;
}
// Require agreement from two different RPC operators before releasing a locally
// reserved claim amount after an ambiguous transaction submission.
export async function expiredWithoutReceipt(record) {
  if (!Number.isSafeInteger(record.slot) || !Number.isSafeInteger(record.height)) return false;
  const checks = await Promise.all(connections.slice(0, 2).map(async connection => {
    const [first, epoch, validity, receipt] = await Promise.all([
      connection.getFirstAvailableBlock(),
      connection.getEpochInfo("finalized"),
      connection.isBlockhashValid(record.blockhash, { commitment: "finalized" }),
      connection.getSignatureStatuses([record.sig], { searchTransactionHistory: true }),
    ]);
    return first <= record.slot && epoch.blockHeight > record.height + 200 &&
      !validity.value && receipt.context.slot >= epoch.absoluteSlot - 32 && !receipt.value[0];
  }));
  return checks.every(Boolean);
}
export const vault = (id) => socialFeePda(String(id), Platform.GitHub);
const marketListeners = new Map();
export function watchMarketAccounts(mints, notify) {
  const connection = connections[0];
  for (const [mint, sub] of marketListeners) {
    if (mints.has(mint)) continue;
    connection.removeAccountChangeListener(sub.id).catch(() => {});
    marketListeners.delete(mint);
  }
  for (const [mint, complete] of mints) {
    const sub = marketListeners.get(mint);
    if (sub?.complete === complete) continue;
    if (sub) connection.removeAccountChangeListener(sub.id).catch(() => {});
    const key = new PublicKey(mint);
    const address = complete ? canonicalPumpPoolPdaWithQuote(key, WBTC) : bondingCurvePda(key);
    const id = connection.onAccountChange(address, () => notify(mint), "finalized");
    marketListeners.set(mint, { id, complete });
  }
}
export const quoteAccount = (id) =>
  getAssociatedTokenAddressSync(WBTC, vault(id), true, TOKEN_PROGRAM_ID);
export function units(input) {
  const s = String(input || "0");
  if (!/^\d{1,9}(\.\d{1,8})?$/.test(s))
    throw Error("Enter a nonnegative WBTC amount with up to eight decimals.");
  const [a, b = ""] = s.split(".");
  return new BN(a + b.padEnd(8, "0"));
}
export async function balances(people) {
  return read(async (c) => {
    const accounts = await c.getMultipleAccountsInfo(
      people.map((p) => quoteAccount(p.id)),
      "finalized",
    );
    return Object.fromEntries(
      people.map((p, i) => {
        const a = accounts[i];
        if (!a) return [p.id, "0"];
        const decoded = unpackAccount(quoteAccount(p.id), a, TOKEN_PROGRAM_ID);
        if (!decoded.owner.equals(vault(p.id)) || !decoded.mint.equals(WBTC))
          throw Error("Unexpected vault token account");
        return [p.id, decoded.amount.toString()];
      }),
    );
  }, true);
}
export { formatWBTC } from "./amounts.js";
const mk = (payer, ixs, block, tables = []) =>
  new VersionedTransaction(
    new TransactionMessage({
      payerKey: payer,
      recentBlockhash: block,
      instructions: ixs,
    }).compileToV0Message(tables),
  );
function fits(tx) {
  try {
    return tx.serialize().length <= 1232;
  } catch {
    return false;
  }
}
export async function launchInstructions(
  c,
  payer,
  mint,
  person,
  terms,
  conversion = null,
) {
  const sdk = new OnlinePumpSdk(c);
  const [q, global] = await Promise.all([
    sdk.resolveQuoteMint(WBTC),
    sdk.fetchGlobal(),
  ]);
  if (!q.quoteTokenProgram.equals(TOKEN_PROGRAM_ID) || q.decimals !== 8)
    throw Error("WBTC mint configuration changed. Launch stopped.");
  if (
    q.source !== "quoteControl" ||
    !global.creatorFeeConfigurable ||
    global.maxConfigurableCreatorFeeBps.ltn(CREATOR_FEE_BPS)
  )
    throw Error(
      "Pump does not currently support the required " +
        creatorFeePercent(CREATOR_FEE_BPS) + " creator fee for a WBTC launch.",
    );
  const creatorFeeBps = new BN(CREATOR_FEE_BPS);
  const receiver = vault(person.id);
  const opts = {
    mint,
    name: terms.name,
    symbol: terms.symbol,
    uri: terms.uri,
    creator: payer,
    user: payer,
    mayhemMode: false,
    creatorFeeBps,
    quoteMint: WBTC,
    quoteTokenProgram: TOKEN_PROGRAM_ID,
  };
  const ix = [ComputeBudgetProgram.setComputeUnitLimit({ units: 1100000 })];
  if (!(await c.getAccountInfo(receiver)))
    ix.push(
      await PUMP_SDK.createSocialFeePda({
        payer,
        userId: person.id,
        platform: Platform.GitHub,
      }),
    );
  const feeOwner = creatorVaultPda(feeSharingConfigPda(mint));
  ix.push(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      getAssociatedTokenAddressSync(WBTC, feeOwner, true),
      feeOwner,
      WBTC,
    ),
    await PUMP_SDK.createV2Instruction(opts),
    await PUMP_SDK.createFeeSharingConfig({ creator: payer, mint, pool: null }),
    await PUMP_SDK.updateFeeSharesV2({
      authority: payer,
      mint,
      currentShareholders: [payer],
      newShareholders: [{ address: receiver, shareBps: 10000 }],
      quoteMint: WBTC,
      quoteTokenProgram: TOKEN_PROGRAM_ID,
      bondingCurveComplete: false,
    }),
  );
  if (Number(terms.buySol) > 0 && !conversion)
    throw Error(
      "Review the SOL conversion quote before preparing this launch.",
    );
  const budget = new BN(conversion?.minimum || 0);
  if (!budget.isZero()) {
    ix.push(...conversion.instructions);
    const [quoteControl, feeConfig] = await Promise.all([
      sdk.fetchQuoteControl(),
      sdk.fetchFeeConfig(),
    ]);
    const curve = newBondingCurve(global, WBTC, quoteControl, creatorFeeBps);
    curve.creator = feeSharingConfigPda(mint);
    const amount = getBuyV3TokenAmountFromQuoteAmount({
      global,
      feeConfig,
      mintSupply: curve.tokenTotalSupply,
      bondingCurve: curve,
      curveBaseTokenBalance: curve.tokenTotalSupply,
      amount: budget,
    });
    if (amount.isZero())
      throw Error("The first buy is below the minimum trade size.");
    ix.push(
      ...(await PUMP_SDK.buyExactQuoteInV3Instructions({
        buybackFeeRecipient: global.buybackFeeRecipients[0],
        bondingCurve: curve,
        associatedUserAccountInfo: null,
        mint,
        user: payer,
        amount,
        quoteAmount: budget,
        slippage: 0,
        quoteTokenProgram: TOKEN_PROGRAM_ID,
      })),
    );
  }
  ix.push(
    SystemProgram.transfer({ fromPubkey: payer, toPubkey: INDEX, lamports: 0 }),
    new TransactionInstruction({
      programId: MEMO,
      keys: [],
      data: Buffer.from([launchMemo, person.id, mint.toBase58()].join("|") + directionTag(person, terms.group)),
    }),
  );
  return ix;
}
export function candidates(ixs, payer, mint) {
  const keys = new Map();
  const programs = new Set(ixs.map((ix) => ix.programId.toBase58()));
  for (const ix of ixs)
    for (const k of ix.keys)
      if (
        !programs.has(k.pubkey.toBase58()) &&
        !k.isSigner &&
        !k.pubkey.equals(payer) &&
        !k.pubkey.equals(mint)
      )
        keys.set(k.pubkey.toBase58(), k.pubkey);
  return [...keys.values()];
}
export async function prepare(provider, person, terms) {
  const c = await read(async (c) => {
    if ((await c.getGenesisHash()) !== chain)
      throw Error("Mainnet connection required");
    return c;
  });
  const payer = new PublicKey(provider.publicKey.toString());
  const mint = Keypair.generate();
  const conversion =
    Number(terms.buySol) > 0
      ? await (
          await import("./first-buy.js")
        ).priceFirstBuy(c, payer, WBTC, terms.buySol)
      : null;
  const ixs = await launchInstructions(
    c,
    payer,
    mint.publicKey,
    person,
    terms,
    conversion,
  );
  const tableKey = "satpack.lut." + payer;
  let table = null;
  const saved = localStorage.getItem(tableKey);
  if (saved) {
    table = (await c.getAddressLookupTable(new PublicKey(saved))).value;
    if (!table?.isActive()) table = null;
  }
  const block = await c.getLatestBlockhash();
  const base = mk(payer, ixs, block.blockhash, table ? [table] : []);
  const context = {
    c,
    payer,
    mint,
    ixs,
    table,
    tableKey,
    conversion,
    accountSetup: conversion?.accountSetup ?? [],
    accountRent: 0,
    setup: null,
  };
  if (!fits(base)) {
    const [create, key] = AddressLookupTableProgram.createLookupTable({
      authority: payer,
      payer,
      recentSlot: await c.getSlot("finalized"),
    });
    const all = candidates(ixs, payer, mint.publicKey);
    const candidate = (addresses) =>
      new AddressLookupTableAccount({
        key,
        state: {
          authority: payer,
          deactivationSlot: 2n ** 64n - 1n,
          lastExtendedSlot: 0,
          lastExtendedSlotStartIndex: 0,
          addresses,
        },
      });
    let keys = all.slice(0, 28);
    if (!fits(mk(payer, ixs, block.blockhash, [candidate(keys)]))) keys = all;
    if (!fits(mk(payer, ixs, block.blockhash, [candidate(keys)])))
      throw Error("This launch is too large. Use a shorter metadata URI.");
    const batches = [];
    for (let pos = 0; pos < keys.length; pos += 28) {
      const extend = AddressLookupTableProgram.extendLookupTable({
        payer,
        authority: payer,
        lookupTable: key,
        addresses: keys.slice(pos, pos + 28),
      });
      const batch = pos === 0 ? [create, extend] : [extend];
      if (!fits(mk(payer, batch, block.blockhash)))
        throw Error("Lookup-table setup exceeds the transaction size limit.");
      batches.push(batch);
    }
    context.setup = {
      batches,
      key,
      rent: await c.getMinimumBalanceForRentExemption(56 + keys.length * 32),
    };
  }
  if (context.accountSetup.length) {
    context.accountRent =
      context.accountSetup.length *
      (await c.getMinimumBalanceForRentExemption(ACCOUNT_SIZE));
  }
  const singleFee = (
    await c.getFeeForMessage(mk(payer, [], block.blockhash).message)
  ).value;
  if (singleFee === null)
    throw Error("The network fee estimate expired. Prepare a fresh quote.");
  context.feeLamports =
    singleFee *
    (base.message.header.numRequiredSignatures +
      (context.setup?.batches.length || 0) +
      Number(context.accountSetup.length > 0));
  return context;
}
async function send(c, provider, payer, ixs, tables, signers, submitted) {
  if (provider.publicKey?.toString() !== payer.toBase58())
    throw Error("The connected wallet changed. Review again.");
  const block = await c.getLatestBlockhash("confirmed");
  const tx = mk(payer, ixs, block.blockhash, tables);
  if (!fits(tx))
    throw Error(
      "The transaction exceeds the network packet size. Shorten the metadata URI or omit the first buy.",
    );
  if (signers.length) tx.sign(signers);
  const sim = await c.simulateTransaction(tx, {
    sigVerify: false,
    commitment: "confirmed",
  });
  if (sim.value.err)
    throw Error(
      "Simulation rejected this transaction. " +
        (sim.value.logs || [])
          .filter((l) =>
            /Error Message:|insufficient|custom program error/i.test(l),
          )
          .slice(0, 2)
          .join(" ")
          .slice(0, 260) +
        " " +
        JSON.stringify(sim.value.err),
    );
  const reviewedBytes = Buffer.from(tx.message.serialize());
  const result = await provider.signTransaction(tx);
  const signed = Array.isArray(result)
    ? VersionedTransaction.deserialize(result[0].signedTransaction)
    : result;
  if (!reviewedBytes.equals(Buffer.from(signed.message.serialize())))
    throw Error("Wallet returned a different transaction.");
  const raw = signed.serialize();
  const sig = (await import("bs58")).default.encode(signed.signatures[0]);
  submitted(sig, block.lastValidBlockHeight);
  await c.sendRawTransaction(raw, { maxRetries: 3, skipPreflight: false });
  await confirm(c, sig, block.lastValidBlockHeight);
  return sig;
}
async function confirm(c, sig, expires) {
  for (let i = 0; i < 90; i++) {
    const s = (
      await c.getSignatureStatuses([sig], { searchTransactionHistory: true })
    ).value[0];
    if (s?.err)
      throw Error("Transaction failed on chain: " + JSON.stringify(s.err));
    if (s && ["confirmed", "finalized"].includes(s.confirmationStatus)) return;
    if ((await c.getBlockHeight()) > expires)
      throw Error("Blockhash expired. Check the receipt before retrying.");
    await delay(1100);
  }
  throw Error("Confirmation is pending. Check the receipt before retrying.");
}
function checkQuote(ctx) {
  if (ctx.conversion && Date.now() - ctx.conversion.time > 180000)
    throw Error(
      "SOL quote expired. Select Review launch to get a fresh quote.",
    );
}
export async function execute(ctx, provider, event) {
  checkQuote(ctx);
  const { c, payer, mint, ixs } = ctx;
  if (ctx.setup) {
    event("wallet", "Approve lookup-table setup in your wallet.");
    while (ctx.setup.batches.length) {
      await send(c, provider, payer, ctx.setup.batches[0], [], [], (sig) =>
        event("setup", sig),
      );
      ctx.setup.batches.shift();
    }
    localStorage.setItem(ctx.tableKey, ctx.setup.key.toBase58());
    for (let i = 0; i < 24; i++) {
      const t = (await c.getAddressLookupTable(ctx.setup.key)).value;
      if (t && (await c.getSlot("confirmed")) > t.state.lastExtendedSlot) {
        ctx.table = t;
        break;
      }
      await delay(500);
    }
    if (!ctx.table)
      throw Error("Lookup table is warming up. Reopen the review shortly.");
    ctx.setup = null;
  }
  checkQuote(ctx);
  if (ctx.accountSetup.length) {
    event(
      "wallet",
      "Approve creation of the token accounts for your first buy.",
    );
    await send(c, provider, payer, ctx.accountSetup, [], [], (sig) =>
      event("accounts", sig),
    );
    ctx.accountSetup = [];
    checkQuote(ctx);
  }
  event(
    "wallet",
    "Approve the launch and the permanent reward allocation in your wallet.",
  );
  return await send(
    c,
    provider,
    payer,
    ixs,
    ctx.table ? [ctx.table] : [],
    [mint],
    (sig, expires) => event("launch", sig, expires),
  );
}
export async function loadRecord(signature, people, commitment = "confirmed") {
  return read(async (c) => {
    const tx = await c.getParsedTransaction(signature, {
      commitment,
      maxSupportedTransactionVersion: 0,
    });
    if (!tx?.meta) throw Error("Launch receipt temporarily unavailable.");
    if (tx.meta.err) return null;
    const instructions = tx.transaction.message.instructions;
    const memo = instructions.find(
      (i) =>
        i.programId.equals(MEMO) &&
        typeof i.parsed === "string" &&
        receiptPrefixes.some((prefix) => i.parsed.startsWith(prefix)),
    );
    if (!memo) return null;
    const [, id, key, tag] = memo.parsed.split("|");
    const person = people.find((p) => p.id === id);
    if (!person) return null;
    const mint = new PublicKey(key);
    if (
      !instructions.some(
        (i) =>
          i.programId.equals(SystemProgram.programId) &&
          i.parsed?.type === "transfer" &&
          i.parsed.info.destination === INDEX.toBase58() &&
          i.parsed.info.lamports === 0,
      )
    )
      return null;
    const create = instructions.find(
      (i) =>
        i.programId.equals(PUMP_PROGRAM_ID) &&
        i.accounts?.[0]?.equals(mint) &&
        i.data,
    );
    if (!create) return null;
    const raw = Buffer.from((await import("bs58")).default.decode(create.data));
    if (
      !raw
        .subarray(0, 8)
        .equals(Buffer.from([214, 144, 76, 236, 95, 139, 49, 180]))
    )
      return null;
    let pos = 8;
    const str = () => {
      const n = raw.readUInt32LE(pos);
      pos += 4;
      if (pos + n > raw.length) throw Error("Invalid create metadata");
      const s = raw.subarray(pos, pos + n).toString();
      pos += n;
      return s;
    };
    const name = str(),
      symbol = str(),
      uri = str();
    const sharing = feeSharingConfigPda(mint);
    const {context, value:[a,b]} = await c.getMultipleAccountsInfoAndContext([bondingCurvePda(mint), sharing], {commitment, minContextSlot:tx.slot});
    if (
      !a?.owner.equals(PUMP_PROGRAM_ID) ||
      !b?.owner.equals(PUMP_FEE_PROGRAM_ID)
    )
      return null;
    const curve = PUMP_SDK.decodeBondingCurve(a),
      config = PUMP_SDK.decodeSharingConfig(b);
    if (
      !curve.quoteMint.equals(WBTC) ||
      !curve.creator.equals(sharing) ||
      !config.mint.equals(mint) ||
      isSharingConfigEditable({ sharingConfig: config }) ||
      config.shareholders.length !== 1 ||
      config.shareholders[0].shareBps !== 10000 ||
      !config.shareholders[0].address.equals(vault(id))
    )
      return null;
    return {
      mint: key,
      direction: recordedDirection(person, tag),
      id,
      name,
      symbol,
      uri,
      signature,
      slot: tx.slot,
      at: tx.blockTime,
      complete: curve.complete,
      creatorFeeBps: curve.creatorFeeBps.toNumber(),
      allocation: { slot:context.slot, quote:curve.quoteMint.toBase58(), config:sharing.toBase58(),
        recipient:config.shareholders[0].address.toBase58(), shareBps:config.shareholders[0].shareBps,
        tokenAccount:quoteAccount(id).toBase58() },
      creator: tx.transaction.message.accountKeys[0].pubkey.toBase58(),
    };
  },commitment === "finalized");
}
export async function board(people, before) {
  const list = await read((c) =>
    c.getSignaturesForAddress(
      INDEX,
      { limit: 30, ...(before ? { before } : {}) },
      "confirmed",
    ), true,
  );
  const sigs = list.filter((s) =>
    !s.err && s.memo && receiptPrefixes.some((prefix) => s.memo.includes(prefix))
  );
  const records = [];
  for (let i = 0; i < sigs.length; i += 3) {
    records.push(
      ...(
        await Promise.all(
          sigs.slice(i, i + 3).map((s) => loadRecord(s.signature, people)),
        )
      ).filter(Boolean),
    );
  }
  return { records, next: list.length === 30 ? list.at(-1).signature : null };
}

export async function distribute(signature, people, provider, event) {
  const record = await loadRecord(signature, people);
  if (!record)
    throw Error("The onchain recipient allocation could not be verified.");
  const payer = new PublicKey(provider.publicKey.toString());
  const c = await read(async (c) => {
    if ((await c.getGenesisHash()) !== chain)
      throw Error("Mainnet connection required");
    return c;
  });
  const { instructions } = await new OnlinePumpSdk(
    c,
  ).buildDistributeCreatorFeesInstructions(new PublicKey(record.mint), {
    quoteMint: WBTC,
    quoteTokenProgram: TOKEN_PROGRAM_ID,
    payer,
  });
  const tables = [];
  const saved = localStorage.getItem("satpack.lut." + payer);
  if (saved) {
    const t = (await c.getAddressLookupTable(new PublicKey(saved))).value;
    if (t?.isActive()) tables.push(t);
  }
  return send(
    c,
    provider,
    payer,
    [
      ComputeBudgetProgram.setComputeUnitLimit({ units: 900000 }),
      ...instructions,
    ],
    tables,
    [],
    event,
  );
}

export async function pumpLaunchState(mint) {
  const curveKey = bondingCurvePda(new PublicKey(mint));
  const account = await read((c) =>
    c.getAccountInfo(curveKey),
  );
  const curve = account?.owner.equals(PUMP_PROGRAM_ID) && PUMP_SDK.decodeBondingCurveNullable(account);
  return curve ? { mint, curve: curveKey.toBase58(), complete: curve.complete, quoteMint: curve.quoteMint.toBase58(),
    realQuoteUnits: curve.realQuoteReserves.toString() } : null;
}
