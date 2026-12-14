const wbtc = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const sol = "So11111111111111111111111111111111111111112";

export function quoteSymbol(info, pair) {
  const address = info?.quoteMint || pair?.quoteToken?.address;
  if (address === sol || address === "11111111111111111111111111111111") return "SOL";
  if (address === wbtc) return "WBTC";
  return !info?.quoteMint || pair?.quoteToken?.address === address ? pair?.quoteToken?.symbol : null;
}

export function curveStage(complete) {
  if (complete === true) return "Curve completed";
  if (complete === false) return "Bonding curve";
  return null;
}

export function selectPair(pairs, mint, official = false) {
  const matching = (Array.isArray(pairs) ? pairs : []).filter(
    (p) => p.chainId === "solana" && p.baseToken?.address === mint,
  );
  const quoted = matching.filter((p) => p.quoteToken?.address === (official ? sol : wbtc));
  const eligible = quoted.length || !official ? quoted : matching;
  if (official) {
    const firstParty = eligible.filter(p => p.dexId === "pumpswap" || p.dexId === "pumpfun");
    if (firstParty.length) return firstParty.sort((a, b) =>
      (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0) || (b.volume?.h24 || 0) - (a.volume?.h24 || 0))[0];
  }
  return eligible.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0] || null;
}
