import { address } from "bitcoinjs-lib";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import bs58 from "bs58";
import {
  WBTC,
  quoteAccount,
  vault,
  read,
  expiredWithoutReceipt,
} from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";
import { claimTransfers } from "./vault-claims.js";

const api = "https://li.quest/v1";
const sol = 1151111081099710,
  btc = 20000000000001;
export const validSignature = (s) =>
  /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s || "") && bs58.decode(s).length === 64;
const units = (s) => typeof s === "string" && /^\d+$/.test(s);
const tokenPrograms = new Set([
  TOKEN_PROGRAM_ID.toBase58(),
  TOKEN_2022_PROGRAM_ID.toBase58(),
]);

export function inputAmount(text) {
  if (!/^\d{1,8}(\.\d{1,8})?$/.test(text))
    throw Error("Enter a WBTC amount with up to eight decimal places.");
  const [n, f = ""] = text.split(".");
  const raw = BigInt(n) * 100000000n + BigInt(f.padEnd(8, "0"));
  if (!raw) throw Error("Enter an amount above zero.");
  return raw.toString();
}
export function bitcoinAddress(text) {
  const value = text.trim();
  try {
    if (/^bc1/i.test(value)) {
      const { prefix, version, data } = address.fromBech32(value);
      if (
        prefix.toLowerCase() !== "bc" ||
        !(
          (version === 0 && [20, 32].includes(data.length)) ||
          (version === 1 && data.length === 32)
        )
      )
        throw Error();
    } else if (![0, 5].includes(address.fromBase58Check(value).version))
      throw Error();
  } catch {
    throw Error(
      "Enter a valid Bitcoin mainnet address, including its checksum.",
    );
  }
  return /^bc1/i.test(value) ? value.toLowerCase() : value;
}
async function json(url) {
  const res = await fetch(url, {
    cache: "no-store",
    credentials: "omit",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "The provider is busy. Try again shortly."
        : "The provider could not return a route or record. Check the amount and try again.",
    );
  return res.json();
}
export function validateQuote(q, sender, recipient, raw) {
  const a = q?.action,
    e = q?.estimate;
  if (
    q?.tool !== "relaydepository" ||
    a?.fromAddress !== sender ||
    a?.toAddress !== recipient ||
    a?.fromChainId !== sol ||
    a?.toChainId !== btc ||
    a.fromToken?.address !== WBTC.toBase58() ||
    a.fromToken.decimals !== 8 ||
    a.toToken?.address !== "bitcoin" ||
    a.toToken.decimals !== 8 ||
    a.fromAmount !== raw ||
    e?.fromAmount !== raw ||
    !units(e.toAmount) ||
    !units(e.toAmountMin) ||
    BigInt(e.toAmountMin) <= 0n ||
    BigInt(e.toAmountMin) > BigInt(e.toAmount) ||
    !q.transactionRequest?.data
  )
    throw Error("The provider quote does not match the requested delivery.");
  const tx = VersionedTransaction.deserialize(
    Buffer.from(q.transactionRequest.data, "base64"),
  );
  if (
    tx.message.header.numRequiredSignatures !== 1 ||
    tx.message.staticAccountKeys[0].toBase58() !== sender ||
    tx.signatures.some((sig) => sig.some(Boolean))
  )
    throw Error("Unexpected transaction signer.");
  return {
    tx,
    sender,
    recipient,
    raw,
    expected: e.toAmount,
    minimum: e.toAmountMin,
    fees: e.feeCosts || [],
    gas: e.gasCosts || [],
    id: q.id,
    expires: Date.now() + 60000,
  };
}
export async function getQuote(sender, recipient, raw) {
  const params = new URLSearchParams({
    fromChain: "SOL",
    toChain: "BTC",
    fromToken: WBTC.toBase58(),
    toToken: "BTC",
    fromAddress: sender,
    toAddress: recipient,
    fromAmount: raw,
    slippage: "0.005",
    allowBridges: "relaydepository",
    integrator: "bitpack",
  });
  return validateQuote(
    await json(api + "/quote?" + params),
    sender,
    recipient,
    raw,
  );
}

export function receivedFromClaim(tx, id, sender) {
  const keys = tx?.transaction?.message?.accountKeys || [];
  const owned = new Set(
    (tx?.meta?.postTokenBalances || [])
      .filter((x) => x.owner === sender && x.mint === WBTC.toBase58())
      .map((x) => String(keys[x.accountIndex]?.pubkey || keys[x.accountIndex])),
  );
  return claimTransfers(tx, vault(id).toBase58(), quoteAccount(id).toBase58())
    .filter((x) => owned.has(x.destination))
    .reduce((sum, x) => sum + x.raw, 0n);
}
export async function verifyClaim(signature, id, sender) {
  if (!validSignature(signature))
    throw Error("Enter the Solana signature from your Pump WBTC claim.");
  const tx = await read((c) => tradeReceipt(c, signature), true);
  const amount = receivedFromClaim(tx, id, sender);
  if (!amount)
    throw Error(
      "This receipt does not show a successful WBTC claim from this vault to your connected wallet.",
    );
  return amount;
}
function isOwnedToken(account, owner) {
  return (
    account &&
    tokenPrograms.has(String(account.owner)) &&
    account.data.length >= 165 &&
    account.data.subarray(32, 64).equals(owner.toBuffer())
  );
}
export async function inspectSpend(c, q) {
  const tx = q.tx,
    m = tx.message,
    user = new PublicKey(q.sender);
  if (
    Date.now() >= q.expires ||
    !(await c.isBlockhashValid(m.recentBlockhash, { commitment: "confirmed" }))
      .value
  )
    throw Error("This quote expired. Get a new quote.");
  const tables = await Promise.all(
    (m.addressTableLookups || []).map(async (x) => {
      const t = (await c.getAddressLookupTable(x.accountKey)).value;
      if (!t) throw Error("A lookup table could not be verified.");
      return t;
    }),
  );
  const keys = m.getAccountKeys({ addressLookupTableAccounts: tables });
  const write = Array.from({ length: keys.length }, (_, i) =>
    m.isAccountWritable(i) ? keys.get(i) : null,
  ).filter(Boolean);
  const ata = getAssociatedTokenAddressSync(WBTC, user).toBase58();
  const pre = await c.getMultipleAccountsInfoAndContext(write, "confirmed");
  const sim = await c.simulateTransaction(tx, {
    commitment: "confirmed",
    minContextSlot: pre.context.slot,
    sigVerify: false,
    accounts: { encoding: "base64", addresses: write.map(String) },
  });
  if (sim.value.err || !sim.value.accounts)
    throw Error(
      "Simulation failed. Check your claimed WBTC and SOL for network fees, then request a new quote.",
    );
  let spent = 0n,
    solDebit;
  for (const [i, key] of write.entries()) {
    const before = pre.value[i],
      after = sim.value.accounts[i];
    if (key.equals(user)) {
      if (
        !before ||
        !after ||
        after.owner !== "11111111111111111111111111111111" ||
        after.data[0] !== ""
      )
        throw Error("Unexpected change to your wallet account.");
      solDebit = BigInt(before.lamports) - BigInt(after.lamports);
    }
    if (!isOwnedToken(before, user)) continue;
    if (!after || String(before.owner) !== after.owner)
      throw Error("Unexpected change to a wallet token account.");
    const post = Buffer.from(after.data[0], "base64"),
      original = Buffer.from(before.data);
    if (key.toBase58() === ata) {
      spent = original.readBigUInt64LE(64) - post.readBigUInt64LE(64);
      original.writeBigUInt64LE(post.readBigUInt64LE(64), 64);
    }
    if (!original.equals(post))
      throw Error(
        "The route changes another token balance or wallet permission.",
      );
  }
  if (spent !== BigInt(q.raw) || solDebit === undefined)
    throw Error(
      "The simulated debit differs from the WBTC amount you requested.",
    );
  return solDebit > 0n ? solDebit : 0n;
}

export async function signDelivery(c, q, wallet, valid, save) {
  const sameWallet = () =>
    String(wallet?.publicKey) === q.sender && valid() && Date.now() < q.expires;
  if (!sameWallet() || (await inspectSpend(c, q)) > q.maxSol || !sameWallet())
    throw Error(
      "The quote, wallet, or estimated SOL debit changed. Review a new quote.",
    );
  const bytes = Buffer.from(q.tx.message.serialize());
  const result = await wallet.signTransaction(q.tx);
  const signed = Array.isArray(result)
    ? VersionedTransaction.deserialize(result[0].signedTransaction)
    : result;
  if (
    !sameWallet() ||
    !bytes.equals(Buffer.from(signed.message.serialize())) ||
    !signed.signatures[0]?.some(Boolean)
  )
    throw Error(
      "Approval expired or the signed transaction changed. Request a new quote.",
    );
  const signature = bs58.encode(signed.signatures[0]);
  const epoch = await c.getEpochInfo("confirmed");
  if (!sameWallet()) throw Error("Approval expired. Review a new quote.");
  save(signature, epoch.blockHeight, epoch.absoluteSlot); // Persist before broadcast, including ambiguous RPC timeouts.
  await c.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
    maxRetries: 2,
    preflightCommitment: "confirmed",
  });
  return signature;
}
export async function deliveryStatus(record) {
  const source = await read((c) =>
    c.getSignatureStatuses([record.sig], { searchTransactionHistory: true }),
  );
  const entry = source.value[0];
  if (entry?.err && entry.confirmationStatus === "finalized")
    return {
      label:
        "Solana rejected this transfer. The WBTC was not sent. You may request a fresh quote.",
      released: true,
    };
  if (!entry && record.height && Date.now() - record.time > 5 * 60 * 1000) {
    if (await expiredWithoutReceipt(record))
      return {
        label:
          "The Solana transfer expired before confirmation. You can request a fresh quote.",
        released: true,
      };
  }
  const status = await json(
    api +
      "/status?" +
      new URLSearchParams({
        txHash: record.sig,
        fromChain: "SOL",
        toChain: "BTC",
      }),
  );
  if (status.status === "NOT_FOUND")
    return { label: "Waiting for the provider to index the Solana transfer." };
  if (
    status.sending?.txHash !== record.sig ||
    Number(status.sending?.chainId) !== sol
  )
    return { label: "Waiting for a matching Solana transfer." };
  if (status.substatus === "REFUNDED")
    return { label: "Provider reports a refund. Check the sending wallet." };
  if (status.status === "FAILED" || status.status === "INVALID")
    return {
      label:
        "Provider reports a failed transfer. Review the Solana receipt and refund status.",
    };
  const hash = status.receiving?.txHash;
  if (
    Number(status.receiving?.chainId) !== btc ||
    !/^[a-f0-9]{64}$/i.test(hash || "")
  )
    return {
      label: "Solana transfer indexed. Waiting for the Bitcoin payout.",
    };
  const tx = await json("https://mempool.space/api/tx/" + hash);
  return bitcoinReceipt(tx, hash, record);
}
export function bitcoinReceipt(tx, hash, record) {
  const received = (tx.vout || [])
    .filter((v) => v.scriptpubkey_address === record.recipient)
    .reduce((n, v) => n + BigInt(v.value), 0n);
  if (tx.txid !== hash || !received || received < BigInt(record.minimum))
    return {
      hash,
      label:
        "Bitcoin output needs review. Check the destination and quoted minimum.",
    };
  const atAddress =
    received.toLocaleString("en-US") + " sats to the quoted address";
  return {
    hash,
    label: tx.status?.confirmed
      ? "Bitcoin block " +
        tx.status.block_height +
        " confirmed " +
        atAddress +
        "."
      : "Bitcoin transaction broadcast with " +
        atAddress +
        ". Waiting for a block.",
  };
}
