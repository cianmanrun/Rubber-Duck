import { read } from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";

// Only advance a checkpoint after reaching its previous signature. A clipped
// archive or a failed receipt leaves the prior checkpoint valid for a retry.
export async function scanSince(
  address,
  target,
  visit,
  connected = () => true,
  maxSlot,
) {
  let before, newest;
  while (connected()) {
    const page = await read(async (c) => {
      const entries = await c.getSignaturesForAddress(
        address,
        { limit: 60, before, ...(maxSlot ? { minContextSlot: maxSlot } : {}) },
        "finalized",
      );
      if (
        entries.length < 60 &&
        !entries.some((row) => row.signature === target)
      )
        throw Error("Incomplete signature history");
      return entries;
    }, true);
    const visible = page.filter(
      (item) => maxSlot == null || item.slot <= maxSlot,
    );
    newest ??= visible[0]?.signature;
    const end = visible.findIndex((item) => item.signature === target);
    const fresh = end < 0 ? visible : visible.slice(0, end);
    for (let i = 0; connected() && i < fresh.length; i += 3) {
      await Promise.all(
        fresh
          .slice(i, i + 3)
          .filter((item) => !item.err)
          .map((item) =>
            read(async (c) => {
              const tx = await tradeReceipt(c, item.signature);
              if (
                tx.meta.err ||
                tx.slot !== item.slot ||
                tx.transaction.signatures[0] !== item.signature
              )
                throw Error("Receipt mismatch");
              visit(tx);
            }, true),
          ),
      );
    }
    if (end >= 0) return newest;
    if (page.length < 60 || before === page.at(-1).signature)
      throw Error("History checkpoint unavailable");
    before = page.at(-1).signature;
  }
  throw Error("Scan interrupted");
}
