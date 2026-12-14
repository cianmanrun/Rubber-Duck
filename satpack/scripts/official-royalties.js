import { PublicKey } from "@solana/web3.js";
import {
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  unpackAccount,
} from "@solana/spl-token";
import {
  PUMP_SDK,
  PUMP_PROGRAM_ID,
  PUMP_FEE_PROGRAM_ID,
  bondingCurvePda,
  feeSharingConfigPda,
  creatorVaultPda,
  canonicalPumpPoolPdaWithQuote,
} from "@pump-fun/pump-sdk";
import {
  PUMP_AMM_SDK,
  PUMP_AMM_PROGRAM_ID,
  coinCreatorVaultAuthorityPda,
} from "@pump-fun/pump-sdk/swap";
import { EventParser } from "@coral-xyz/anchor";
import bs58 from "bs58";
import { read } from "../src/protocol.js";
import { official } from "../src/official-token.js";

const mint = new PublicKey(official.mint);
const config = feeSharingConfigPda(mint);
const vault = creatorVaultPda(config);
const swapOwner = coinCreatorVaultAuthorityPda(config);
const swapAta = getAssociatedTokenAddressSync(NATIVE_MINT, swapOwner, true);
const program = PUMP_SDK.offlinePumpProgram;
const distributeTags = new Set(
  program.idl.instructions
    .filter((i) =>
      ["distributeCreatorFees", "distributeCreatorFeesV2"].includes(i.name),
    )
    .map((i) => Buffer.from(i.discriminator).toString("hex")),
);

export async function royaltyBalance() {
  return read(async (c) => {
    const { context, value } = await c.getMultipleAccountsInfoAndContext(
      [
        bondingCurvePda(mint),
        vault,
        canonicalPumpPoolPdaWithQuote(mint, NATIVE_MINT),
        swapAta,
        config,
      ],
      "finalized",
    );
    const [bc, sol, pool, wrapped, sharing] = value;
    if (
      !bc?.owner.equals(PUMP_PROGRAM_ID) ||
      !sharing?.owner.equals(PUMP_FEE_PROGRAM_ID)
    )
      throw Error("Official market accounts unavailable");
    const curve = PUMP_SDK.decodeBondingCurve(bc);
    if (
      !curve.creator.equals(config) ||
      !(
        curve.quoteMint.equals(PublicKey.default) ||
        curve.quoteMint.equals(NATIVE_MINT)
      ) ||
      !PUMP_SDK.decodeSharingConfig(sharing).mint.equals(mint)
    )
      throw Error("Official fee destination changed");
    let pending = BigInt(curve.creatorFee.toString());
    if (sol) {
      const rent = await c.getMinimumBalanceForRentExemption(sol.data.length);
      pending += BigInt(Math.max(0, sol.lamports - rent));
    }
    if (pool) {
      if (!pool.owner.equals(PUMP_AMM_PROGRAM_ID))
        throw Error("Unknown pool owner");
      const state = PUMP_AMM_SDK.decodePool(pool);
      if (
        !state.baseMint.equals(mint) ||
        !state.quoteMint.equals(NATIVE_MINT) ||
        !state.coinCreator.equals(config)
      )
        throw Error("Official pool allocation changed");
      pending += BigInt(state.creatorFees.toString());
    }
    if (wrapped) {
      const state = unpackAccount(swapAta, wrapped, TOKEN_PROGRAM_ID);
      if (!state.owner.equals(swapOwner) || !state.mint.equals(NATIVE_MINT))
        throw Error("Unexpected SOL fee account");
      pending += state.amount;
    }
    const time = await c.getBlockTime(context.slot);
    if (!Number.isSafeInteger(time)) throw Error("Block time unavailable");
    return { slot: context.slot, time, pending: String(pending) };
  }, true);
}

export const feeVault = vault;
export function royaltyInReceipt(tx) {
  const inner = tx.meta.innerInstructions;
  const ixs = [
    ...tx.transaction.message.instructions,
    ...(inner || []).flatMap((g) => g.instructions),
  ];
  const pump = ixs.filter(
    (ix) => String(ix.programId) === PUMP_PROGRAM_ID.toBase58() && ix.data,
  );
  const tagged = pump.filter(
    (ix) =>
      distributeTags.has(
        Buffer.from(bs58.decode(ix.data)).subarray(0, 8).toString("hex"),
      ) && ix.accounts?.map(String).includes(official.mint),
  );
  if (!tagged.length) {
    if (
      !Array.isArray(inner) &&
      (!tx.meta.logMessages ||
        tx.meta.logMessages.some((l) => /invoke \[[2-9]/.test(l)))
    )
      throw Error("Incomplete instruction history");
    return 0n;
  }
  const matches = (e) =>
    e?.name === "distributeCreatorFeesEvent" &&
    e.data.mint.equals(mint) &&
    e.data.sharingConfig.equals(config) &&
    (e.data.quoteMint.equals(PublicKey.default) ||
      e.data.quoteMint.equals(NATIVE_MINT));
  const events = [];
  for (const ix of pump) {
    const bytes = Buffer.from(bs58.decode(ix.data));
    if (bytes.subarray(0, 8).toString("hex") !== "e445a52e51cb9a1d") continue;
    const event = program.coder.events.decode(
      bytes.subarray(8).toString("base64"),
    );
    if (matches(event)) events.push(event);
  }
  const verified =
    events.length === tagged.length
      ? events
      : [
          ...new EventParser(PUMP_PROGRAM_ID, program.coder).parseLogs(
            tx.meta.logMessages || [],
          ),
        ].filter(matches);
  if (verified.length !== tagged.length)
    throw Error("Incomplete SOL distribution receipt");
  return verified.reduce(
    (sum, e) => sum + BigInt(e.data.distributed.toString()),
    0n,
  );
}
