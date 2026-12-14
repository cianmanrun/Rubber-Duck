import { PublicKey } from "@solana/web3.js";
import { feeSharingConfigPda } from "@pump-fun/pump-sdk";
import { read } from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";
import { ledgerRows } from "./ledger-receipts.js";

// The configuration is created in the launch transaction and is specific to
// one mint, even when several projects share a contributor's destination.
export async function scanProjectTransfers(record, account, owner, previousHead, accept, connected) {
  const address = feeSharingConfigPda(new PublicKey(record.mint));
  const target = previousHead || record.signature;
  let before, newest;
  while (connected()) {
    const page = await read(c => c.getSignaturesForAddress(address, {limit: 60, before}, "finalized"), true);
    newest ??= page[0]?.signature;
    const end = page.findIndex(item => item.signature === target);
    const items = end < 0 ? page : page.slice(0, end);
    for (let i = 0; connected() && i < items.length; i += 3) {
      await Promise.all(items.slice(i,i+3).filter(item => !item.err).map(async item => {
        const rows = await read(async c => {
          const tx = await tradeReceipt(c, item.signature);
          if (tx.transaction.signatures[0] !== item.signature || !Array.isArray(tx.meta.innerInstructions))
            throw Error("Incomplete receipt");
          return ledgerRows(tx, account, owner);
        }, true);
        for (const row of rows) if (row.mint === record.mint && row.kind === "distribution") accept(row);
      }));
    }
    if (end >= 0) return newest;
    if (!page.length || page.length < 60 || page.at(-1).slot < record.slot) throw Error("Archive coverage incomplete");
    before = page.at(-1).signature;
  }
  throw Error("Page closed");
}
