import test from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { address } from "bitcoinjs-lib";
import {
  Keypair,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { PUMP_FEE_PROGRAM_ID } from "@pump-fun/pump-sdk";
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { WBTC, quoteAccount, vault } from "../src/protocol.js";
import {
  inputAmount,
  bitcoinAddress,
  bitcoinReceipt,
  receivedFromClaim,
  signDelivery,
  validateQuote,
} from "../src/btc-delivery.js";

test("Bitcoin confirmation checks the payout transaction, destination and quote minimum", () => {
  const record = { recipient: "destination", minimum: "5000" },
    hash = "a".repeat(64);
  const tx = {
    txid: hash,
    status: { confirmed: false },
    vout: [{ scriptpubkey_address: "destination", value: 5001 }],
  };
  assert.match(bitcoinReceipt(tx, hash, record).label, /Waiting for a block/);
  tx.status = { confirmed: true, block_height: 1000 };
  assert.match(
    bitcoinReceipt(tx, hash, record).label,
    /block 1000 confirmed 5,001 sats/,
  );
  for (const bad of [
    { ...record, recipient: "other" },
    { ...record, minimum: "5002" },
  ])
    assert.match(bitcoinReceipt(tx, hash, bad).label, /needs review/);
  assert.match(
    bitcoinReceipt({ ...tx, txid: "b".repeat(64) }, hash, record).label,
    /needs review/,
  );
});

test("persist the signed reference before submission, and stop on wallet rejection, fee change or storage failure", async () => {
  const payer = Keypair.generate(),
    owner = payer.publicKey,
    ata = getAssociatedTokenAddressSync(WBTC, owner);
  const ix = new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [{ pubkey: ata, isSigner: false, isWritable: true }],
    data: Buffer.alloc(1),
  });
  const message = new TransactionMessage({
    payerKey: owner,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [ix],
  }).compileToV0Message();
  const q = {
    sender: String(owner),
    raw: "100",
    expires: Date.now() + 60000,
    tx: new VersionedTransaction(message),
    maxSol: 5000n,
  };
  const original = Buffer.alloc(165);
  owner.toBuffer().copy(original, 32);
  original.writeBigUInt64LE(125n, 64);
  const post = Buffer.from(original);
  post.writeBigUInt64LE(25n, 64);
  const events = [];
  const rpc = {
    isBlockhashValid: async () => ({ value: true }),
    getMultipleAccountsInfoAndContext: async () => ({
      context: { slot: 1 },
      value: [
        {
          owner: SystemProgram.programId,
          data: Buffer.alloc(0),
          lamports: 100000,
        },
        { owner: TOKEN_PROGRAM_ID, data: original },
      ],
    }),
    simulateTransaction: async () => ({
      value: {
        err: null,
        accounts: [
          {
            owner: String(SystemProgram.programId),
            lamports: 95000,
            data: ["", "base64"],
          },
          {
            owner: String(TOKEN_PROGRAM_ID),
            data: [post.toString("base64"), "base64"],
          },
        ],
      },
    }),
    getEpochInfo: async () => ({ blockHeight: 100, absoluteSlot: 105 }),
    sendRawTransaction: async () => events.push("broadcast"),
  };
  const wallet = {
    publicKey: owner,
    signTransaction: async (tx) => {
      tx.sign([payer]);
      return tx;
    },
  };
  const save = (sig, h, slot) => {
    assert.equal(bs58.decode(sig).length, 64);
    assert.equal(h, 100);
    assert.equal(slot, 105);
    events.push("saved");
  };
  await assert.rejects(
    signDelivery(
      rpc,
      q,
      {
        ...wallet,
        signTransaction: async () => {
          throw Error("rejected");
        },
      },
      () => true,
      save,
    ),
    /rejected/,
  );
  await assert.rejects(
    signDelivery(rpc, { ...q, maxSol: 4999n }, wallet, () => true, save),
    /debit changed/,
  );
  await assert.rejects(
    signDelivery(
      rpc,
      q,
      wallet,
      () => true,
      () => {
        throw Error("storage");
      },
    ),
    /storage/,
  );
  assert.deepEqual(events, []);
  await signDelivery(rpc, q, wallet, () => true, save);
  assert.deepEqual(events, ["saved", "broadcast"]);
});

test("native delivery checks exact WBTC base units and Bitcoin mainnet address checksums", () => {
  assert.equal(inputAmount("0.00000001"), "1");
  for (const x of ["0", "-1", "1e3", "0.000000001", "NaN"])
    assert.throws(() => inputAmount(x));
  for (const [version, len] of [
    [0, 20],
    [0, 32],
    [1, 32],
  ]) {
    const a = address.toBech32(Buffer.alloc(len, 3), version, "bc");
    assert.equal(bitcoinAddress(a.toUpperCase()), a);
    assert.throws(() =>
      bitcoinAddress(address.toBech32(Buffer.alloc(len, 3), version, "tb")),
    );
    assert.throws(() =>
      bitcoinAddress(a.slice(0, -1) + (a.endsWith("q") ? "p" : "q")),
    );
  }
  assert.throws(() => bitcoinAddress(WBTC.toBase58()));
});

test("eligibility requires a successful Pump WBTC claim from this vault to this wallet", () => {
  const id = "7133040",
    owner = vault(id).toBase58(),
    source = quoteAccount(id).toBase58();
  const sender = Keypair.generate().publicKey.toBase58(),
    dest = Keypair.generate().publicKey.toBase58();
  const tx = {
    transaction: {
      message: {
        accountKeys: [{ pubkey: dest }],
        instructions: [
          {
            programId: PUMP_FEE_PROGRAM_ID.toBase58(),
            data: bs58.encode(Buffer.from("114df0863abc3595", "hex")),
            accounts: ["payer", owner, WBTC.toBase58(), source, dest],
          },
        ],
      },
    },
    meta: {
      err: null,
      postTokenBalances: [
        { owner: sender, mint: WBTC.toBase58(), accountIndex: 0 },
      ],
      innerInstructions: [
        {
          index: 0,
          instructions: [
            {
              programId: TOKEN_PROGRAM_ID.toBase58(),
              stackHeight: 2,
              parsed: {
                type: "transferChecked",
                info: {
                  source,
                  destination: dest,
                  authority: owner,
                  tokenAmount: { amount: "301" },
                },
              },
            },
          ],
        },
      ],
    },
  };
  assert.equal(receivedFromClaim(tx, id, sender), 301n);
  assert.equal(receivedFromClaim(tx, "1", sender), 0n);
  assert.equal(receivedFromClaim(tx, id, dest), 0n);
  tx.meta.err = { InstructionError: [0, "Custom"] };
  assert.equal(receivedFromClaim(tx, id, sender), 0n);
});

test("quote binds the sender, Bitcoin network, recipient, minimum and Wormhole mint", () => {
  const key = Keypair.generate().publicKey,
    sender = key.toBase58();
  const recipient = address.toBech32(Buffer.alloc(20, 9), 0, "bc"),
    amount = "100000";
  const msg = new TransactionMessage({
    payerKey: key,
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
    instructions: [],
  }).compileToV0Message();
  const q = {
    tool: "relaydepository",
    action: {
      fromAddress: sender,
      toAddress: recipient,
      fromChainId: 1151111081099710,
      toChainId: 20000000000001,
      fromToken: { address: WBTC.toBase58(), decimals: 8 },
      toToken: { address: "bitcoin", decimals: 8 },
      fromAmount: amount,
    },
    estimate: { fromAmount: amount, toAmount: "99500", toAmountMin: "99000" },
    transactionRequest: {
      data: Buffer.from(new VersionedTransaction(msg).serialize()).toString(
        "base64",
      ),
    },
  };
  assert.equal(validateQuote(q, sender, recipient, amount).minimum, "99000");
  assert.throws(() => validateQuote(q, sender, "another", amount));
  assert.throws(() => validateQuote(q, sender, recipient, "99999"));
  assert.throws(() =>
    validateQuote(
      { ...q, estimate: { ...q.estimate, toAmountMin: "0" } },
      sender,
      recipient,
      amount,
    ),
  );
  assert.throws(() =>
    validateQuote(
      { ...q, action: { ...q.action, toChainId: 1 } },
      sender,
      recipient,
      amount,
    ),
  );
});
