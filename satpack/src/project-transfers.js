import { PublicKey } from "@solana/web3.js";
import { feeSharingConfigPda } from "@pump-fun/pump-sdk";
import { scanSince } from "./finalized-history.js";
import { ledgerRows } from "./ledger-receipts.js";

// The configuration is created in the launch transaction and is specific to
// one mint, even when several projects share a contributor's destination.
export async function scanProjectTransfers(
  record,
  account,
  owner,
  previousHead,
  accept,
  connected,
  maxSlot,
) {
  const address = feeSharingConfigPda(new PublicKey(record.mint));
  return scanSince(
    address,
    previousHead || record.signature,
    (tx) => {
      if (!Array.isArray(tx.meta.innerInstructions))
        throw Error("Incomplete receipt");
      for (const row of ledgerRows(tx, account, owner)) {
        if (row.mint === record.mint && row.kind === "distribution")
          accept(row);
      }
    },
    connected,
    maxSlot,
  );
}
