import BN from "bn.js";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  NATIVE_MINT,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  createSyncNativeInstruction,
} from "@solana/spl-token";
import { Percentage } from "@orca-so/common-sdk";
import {
  buildWhirlpoolClient,
  WhirlpoolContext,
  WhirlpoolIx,
  swapQuoteByInputToken,
  IGNORE_CACHE,
  ORCA_WHIRLPOOL_PROGRAM_ID,
  PDAUtil,
} from "@orca-so/whirlpools-sdk";
const poolKey = new PublicKey("B5EwJVDuAauzUEEdwvbuXzbFFgEYnUqqS37TUM1c4PQA");
const tolerance = Percentage.fromFraction(50, 10000);
export function lamports(value) {
  const s = String(value || "0");
  if (!/^\d{1,9}(\.\d{1,9})?$/.test(s))
    throw Error("Enter a nonnegative SOL amount with up to nine decimals.");
  const [whole, fraction = ""] = s.split(".");
  return BigInt(whole) * 1000000000n + BigInt(fraction.padEnd(9, "0"));
}
export async function priceFirstBuy(connection, payer, quoteMint, value) {
  const input = lamports(value);
  if (input === 0n) return null;
  const context = WhirlpoolContext.from(connection, { publicKey: payer });
  const pool = await buildWhirlpoolClient(context).getPool(
      poolKey,
      IGNORE_CACHE,
    ),
    data = pool.getData();
  if (
    !data.tokenMintA.equals(NATIVE_MINT) ||
    !data.tokenMintB.equals(quoteMint)
  )
    throw Error("The SOL/WBTC pool mints do not match.");
  const quote = await swapQuoteByInputToken(
    pool,
    NATIVE_MINT,
    new BN(input.toString()),
    tolerance,
    ORCA_WHIRLPOOL_PROGRAM_ID,
    context.fetcher,
    IGNORE_CACHE,
  );
  if (
    !quote.aToB ||
    !quote.amountSpecifiedIsInput ||
    !quote.estimatedAmountIn.eq(new BN(input.toString())) ||
    quote.otherAmountThreshold.isZero()
  )
    throw Error(
      "This pool cannot fill the specified SOL amount. Try another amount.",
    );
  const solAccount = getAssociatedTokenAddressSync(NATIVE_MINT, payer),
    wbtcAccount = getAssociatedTokenAddressSync(quoteMint, payer);
  const swap = WhirlpoolIx.swapIx(context.program, {
    ...quote,
    whirlpool: poolKey,
    tokenOwnerAccountA: solAccount,
    tokenOwnerAccountB: wbtcAccount,
    tokenVaultA: data.tokenVaultA,
    tokenVaultB: data.tokenVaultB,
    oracle: PDAUtil.getOracle(ORCA_WHIRLPOOL_PROGRAM_ID, poolKey).publicKey,
    tokenAuthority: payer,
  });
  const accounts = [solAccount, wbtcAccount];
  const accountInfo = await connection.getMultipleAccountsInfo(accounts);
  const accountSetup = accounts.flatMap((address, i) =>
    accountInfo[i]
      ? []
      : [
          createAssociatedTokenAccountIdempotentInstruction(
            payer,
            address,
            payer,
            i === 0 ? NATIVE_MINT : quoteMint,
          ),
        ],
  );
  return {
    input: input.toString(),
    expected: quote.estimatedAmountOut.toString(),
    minimum: quote.otherAmountThreshold.toString(),
    time: Date.now(),
    accountSetup,
    instructions: [
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: solAccount,
        lamports: input,
      }),
      createSyncNativeInstruction(solAccount),
      ...swap.instructions,
    ],
  };
}
