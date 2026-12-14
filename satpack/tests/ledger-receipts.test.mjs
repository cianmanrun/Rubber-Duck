import test from "node:test";
import assert from "node:assert/strict";
import bs58 from "bs58";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { createRequire } from "node:module";
const { PUMP_PROGRAM_ID, PUMP_FEE_PROGRAM_ID } = createRequire(import.meta.url)("@pump-fun/pump-sdk");
import { ledgerRows, official } from "../src/ledger-receipts.js";

const wbtc = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
function receipt(instructions, innerInstructions = []) {
  return {
    slot: 12,
    blockTime: 100,
    transaction: { signatures: ["signature"], message: { instructions } },
    meta: { err: null, innerInstructions },
  };
}
function burn(info = {}, type = "burnChecked") {
  return {
    programId: TOKEN_2022_PROGRAM_ID.toBase58(),
    parsed: {
      type,
      info: {
        mint: official.mint,
        account: official.account,
        authority: official.creator,
        tokenAmount: { amount: "100000000002" },
        ...info,
      },
    },
  };
}
test("aggregate actual burns per receipt and ignore transfers, other mints, other signers and failed transactions", () => {
  const tx = receipt(
    [
      burn(),
      burn({ mint: "another" }),
      burn({ authority: "unrelated" }),
      burn({}, "transferChecked"),
    ],
    [
      {
        index: 0,
        instructions: [{ ...burn({ amount: "2" }, "burn"), stackHeight: 2 }],
      },
    ],
  );
  const rows = ledgerRows(tx, official.account, official.creator);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].raw, "100000000004");
  tx.meta.err = {};
  assert.deepEqual(ledgerRows(tx, official.account, official.creator), []);
});
const token = TOKEN_PROGRAM_ID.toBase58();
function transfer(source, destination, authority, amount, height = 2) {
  return {
    programId: token,
    stackHeight: height,
    parsed: {
      type: "transferChecked",
      info: {
        source,
        destination,
        authority,
        mint: wbtc,
        tokenAmount: { amount },
      },
    },
  };
}
const data = (hex) => bs58.encode(Buffer.from(hex, "hex"));
test("only direct Pump distributions to the chosen WBTC account count", () => {
  const dist = {
    programId: PUMP_PROGRAM_ID.toBase58(),
    data: data("ffcb134ff444089f"),
    accounts: [
      "payer",
      "project",
      "curve",
      "config",
      "feeAuthority",
      "",
      "",
      "",
      "source",
      wbtc,
      token,
    ],
  };
  const valid = transfer("source", "vault", "feeAuthority", "42");
  const tx = receipt(
    [dist, valid],
    [
      {
        index: 0,
        instructions: [
          valid,
          { ...valid, stackHeight: 3 },
          transfer("other", "vault", "feeAuthority", "100"),
        ],
      },
    ],
  );
  assert.deepEqual(
    ledgerRows(tx, "vault", "owner").map((r) => [r.kind, r.mint, r.raw]),
    [["distribution", "project", "42"]],
  );
  assert.deepEqual(ledgerRows(tx, "otherVault", "owner"), []);
});
test("verified owner claims are kept separate from per-project distributions", () => {
  const claim = {
    programId: PUMP_FEE_PROGRAM_ID.toBase58(),
    data: data("114df0863abc3595"),
    accounts: ["payer", "owner", wbtc, "vault", "recipient"],
  };
  const tx = receipt(
    [claim],
    [
      {
        index: 0,
        instructions: [transfer("vault", "recipient", "owner", "37")],
      },
    ],
  );
  assert.deepEqual(
    ledgerRows(tx, "vault", "owner").map((r) => [r.kind, r.mint, r.raw]),
    [["claim", "", "37"]],
  );
  assert.deepEqual(ledgerRows(tx, "vault", "otherOwner"), []);
});
