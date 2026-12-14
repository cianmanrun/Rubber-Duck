const wbtc = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";

export function selectPair(pairs, mint, official = false) {
  const matching = (Array.isArray(pairs) ? pairs : []).filter(
    (p) => p.chainId === "solana" && p.baseToken?.address === mint,
  );
  const wbtcPairs = matching.filter((p) => p.quoteToken?.address === wbtc);
  const eligible = wbtcPairs.length || !official ? wbtcPairs : matching;
  return eligible.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0] || null;
}
