import bs58 from "bs58";

import { official } from "./official-token.js";
export { official };
const PUMP_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
const PUMP_FEE_PROGRAM_ID = "pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ";
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const wbtc = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const tag = (ix) =>
  ix.data
    ? Buffer.from(bs58.decode(ix.data)).subarray(0, 8).toString("hex")
    : "";

// Parsed RPC includes the top-level instruction and the ordered CPI tree.
// Pair each payout only with a token transfer performed by that invocation.
function calls(tx) {
  const groups = new Map(
    (tx.meta.innerInstructions || []).map((g) => [g.index, g.instructions]),
  );
  return tx.transaction.message.instructions.flatMap((top, i) => {
    const inner = groups.get(i) || [];
    const stack = [{ ix: top, depth: 1, children: [] }];
    const found = [...stack];
    for (const ix of inner) {
      const depth = ix.stackHeight;
      if (depth == null) {
        found.push({ ix, children: [] });
        continue;
      }
      while (stack.length && stack.at(-1).depth >= depth) stack.pop();
      if (stack.at(-1)?.depth === depth - 1) stack.at(-1).children.push(ix);
      const item = { ix, depth, children: [] };
      stack.push(item);
      found.push(item);
    }
    return found;
  });
}
export function ledgerRows(tx, account, owner) {
  if (!tx?.meta || tx.meta.err) return [];
  const amounts = new Map();
  function add(kind, mint, raw) {
    if (!/^\d+$/.test(raw) || BigInt(raw) === 0n) return;
    const key = kind + "/" + mint;
    amounts.set(key, (amounts.get(key) || 0n) + BigInt(raw));
  }
  for (const { ix, children } of calls(tx)) {
    const info = ix.parsed?.info;
    if (account === official.account) {
      if (
        String(ix.programId) === TOKEN_2022_PROGRAM_ID &&
        ["burn", "burnChecked"].includes(ix.parsed?.type) &&
        info.mint === official.mint &&
        info.authority === official.creator &&
        info.account === official.account
      )
        add("burn", official.mint, info.amount ?? info.tokenAmount?.amount);
      continue;
    }
    const keys = ix.accounts?.map(String);
    if (!keys) continue;
    const distribution =
      String(ix.programId) === PUMP_PROGRAM_ID &&
      tag(ix) === "ffcb134ff444089f" &&
      keys[9] === wbtc &&
      keys[10] === TOKEN_PROGRAM_ID;
    const claim =
      String(ix.programId) === PUMP_FEE_PROGRAM_ID &&
      tag(ix) === "114df0863abc3595" &&
      keys[1] === owner &&
      keys[2] === wbtc &&
      keys[3] === account;
    if (!distribution && !claim) continue;
    for (const child of children) {
      const transfer = child.parsed?.info;
      if (
        String(child.programId) !== TOKEN_PROGRAM_ID ||
        !["transfer", "transferChecked"].includes(child.parsed?.type) ||
        (transfer.mint && transfer.mint !== wbtc)
      )
        continue;
      if (
        distribution &&
        transfer.destination === account &&
        transfer.source === keys[8] &&
        transfer.authority === keys[4]
      )
        add(
          "distribution",
          keys[1],
          transfer.amount ?? transfer.tokenAmount?.amount,
        );
      if (
        claim &&
        transfer.source === account &&
        transfer.destination === keys[4] &&
        transfer.authority === owner
      )
        add("claim", "", transfer.amount ?? transfer.tokenAmount?.amount);
    }
  }
  return [...amounts].map(([key, raw]) => {
    const [kind, mint] = key.split("/");
    return {
      signature: tx.transaction.signatures[0],
      slot: tx.slot,
      time: tx.blockTime,
      kind,
      mint,
      raw: String(raw),
    };
  });
}
