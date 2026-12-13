import { EventParser } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import {
  bondingCurvePda,
  getPumpProgram,
  PUMP_PROGRAM_ID,
  PUMP_SDK,
} from "@pump-fun/pump-sdk";
import { read, WBTC } from "./protocol.js";

export async function chainPrices(mintAddress, poolAddress) {
  const mint = new PublicKey(mintAddress);
  const curveKey = bondingCurvePda(mint);
  return read(async (c) => {
    const [curveInfo, mintInfo] = await c.getMultipleAccountsInfo(
      [curveKey, mint],
      "confirmed",
    );
    if (!mintInfo || !curveInfo?.owner.equals(PUMP_PROGRAM_ID)) return [];
    const curve = PUMP_SDK.decodeBondingCurve(curveInfo);
    if (!curve.quoteMint.equals(WBTC)) return [];
    const scale = 10 ** (mintInfo.data[44] - 8);
    const points = [];
    const price = (base, quote) =>
      (Number(quote.toString()) / Number(base.toString())) * scale;
    if (!curve.complete) {
      points.push([
        Math.floor(Date.now() / 1000),
        price(curve.virtualTokenReserves, curve.virtualQuoteReserves),
      ]);
    }
    if (curve.complete && !poolAddress) return points;
    try {
      const pool = curve.complete ? new PublicKey(poolAddress) : curveKey;
      const recent = await c.getSignaturesForAddress(
        pool,
        { limit: 16 },
        "confirmed",
      );
      const signatures = recent
        .filter((s) => !s.err && s.blockTime >= Date.now() / 1000 - 86400)
        .map((s) => s.signature);
      if (!signatures.length) return points;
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
      const parser = new EventParser(PUMP_PROGRAM_ID, getPumpProgram(c).coder);
      for (const tx of receipts.reverse()) {
        if (!tx?.blockTime || !tx.meta || tx.meta.err) continue;
        if (!curve.complete) {
          for (const event of parser.parseLogs(tx.meta.logMessages || [])) {
            const d = event.data;
            if (
              event.name.toLowerCase() === "tradeevent" &&
              d.mint?.equals(mint) &&
              d.quoteMint?.equals(WBTC) &&
              d.virtualQuoteReserves &&
              d.virtualTokenReserves
            )
              points.push([
                tx.blockTime,
                price(d.virtualTokenReserves, d.virtualQuoteReserves),
              ]);
          }
        } else {
          const sum = (balances, token) =>
            (balances || [])
              .filter((b) => b.owner === poolAddress && b.mint === token)
              .reduce((n, b) => n + BigInt(b.uiTokenAmount.amount), 0n);
          const delta = (token) =>
            sum(tx.meta.postTokenBalances, token) -
            sum(tx.meta.preTokenBalances, token);
          const base = delta(mintAddress),
            quote = delta(WBTC.toBase58());
          if (base * quote < 0n)
            points.push([tx.blockTime, Math.abs(price(base, quote))]);
        }
      }
    } catch (error) {
      if (!points.length) throw error;
    }
    return points;
  });
}
