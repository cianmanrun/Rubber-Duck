import { EventParser } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import {
  bondingCurvePda,
  getPumpProgram,
  PUMP_PROGRAM_ID,
  canonicalPumpPoolPdaWithQuote,
  isSolLikeQuoteMint,
  PUMP_AMM_PROGRAM_ID,
  getPumpAmmProgram,
  PUMP_SDK,
} from "@pump-fun/pump-sdk";
import { read, WBTC } from "./protocol.js";

export async function chainPrices(mintAddress) {
  const mint = new PublicKey(mintAddress);
  const curveKey = bondingCurvePda(mint);
  return read(async (c) => {
    const [curveInfo, mintInfo] = await c.getMultipleAccountsInfo(
      [curveKey, mint],
      "confirmed",
    );
    if (!mintInfo || !curveInfo?.owner.equals(PUMP_PROGRAM_ID)) return null;
    const curve = PUMP_SDK.decodeBondingCurve(curveInfo);
    const sol = isSolLikeQuoteMint(curve.quoteMint);
    if (!sol && !curve.quoteMint.equals(WBTC)) return null;
    const quoteMint = sol ? NATIVE_MINT : WBTC;
    const unit = sol ? "SOL" : "WBTC";
    const scale = 10 ** (mintInfo.data[44] - (sol ? 9 : 8));
    const points = [];
    const price = (base, quote) =>
      (Number(quote.toString()) / Number(base.toString())) * scale;
    try {
      const pool = curve.complete ? canonicalPumpPoolPdaWithQuote(mint, quoteMint) : curveKey;
      const recent = await c.getSignaturesForAddress(
        pool,
        { limit: 16 },
        "confirmed",
      );
      const signatures = recent
        .filter((s) => !s.err && s.blockTime >= Date.now() / 1000 - 86400)
        .map((s) => s.signature);
      if (!signatures.length) return { points, unit };
      const options = {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      };
      let receipts;
      try {
        receipts = await c.getTransactions(signatures, options);
      } catch {
        // Some public RPCs serve individual requests but reject batches.
      }
      if (!receipts?.some(Boolean)) {
        receipts = [];
        const latest = signatures.slice(0, 8);
        for (let i = 0; i < latest.length; i += 3) {
          receipts.push(
            ...(await Promise.all(
              latest
                .slice(i, i + 3)
                .map((signature) =>
                  c.getTransaction(signature, options).catch(() => null),
                ),
            )),
          );
        }
      }
      const parser = curve.complete
        ? new EventParser(PUMP_AMM_PROGRAM_ID, getPumpAmmProgram(c).coder)
        : new EventParser(PUMP_PROGRAM_ID, getPumpProgram(c).coder);
      for (const tx of receipts.reverse()) {
        if (!tx?.blockTime || !tx.meta || tx.meta.err) continue;
        for (const event of parser.parseLogs(tx.meta.logMessages || [])) {
          const d = event.data, name = event.name.toLowerCase();
          if (!curve.complete && name === "tradeevent" && d.mint?.equals(mint)) {
            const quote = sol && !d.quoteAmount?.gtn(0) ? d.solAmount : d.quoteAmount;
            if (quote?.gtn(0) && d.tokenAmount?.gtn(0))
              points.push([tx.blockTime, price(d.tokenAmount, quote)]);
          } else if (curve.complete && d.pool?.equals(pool)) {
            if (name === "buyevent") points.push([tx.blockTime, price(d.baseAmountOut, d.quoteAmountIn)]);
            if (name === "sellevent") points.push([tx.blockTime, price(d.baseAmountIn, d.quoteAmountOut)]);
          }
        }
      }
    } catch (error) {
      if (!points.length) throw error;
    }
    return { points, unit };
  });
}
