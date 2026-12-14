const chain = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";
const api = "https://frontend-api-v3.pump.fun";
const intervals = new Set(["1s", "30s", "1m", "15m", "1h", "4h", "1d"]);

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET") return res.status(405).setHeader("Allow", "GET").end();
  const { mint, interval } = req.query;
  if (typeof mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ||
      (interval !== undefined && !intervals.has(interval)))
    return res.status(400).json({ error: "Invalid mint or interval." });
  try {
    const options = { signal: AbortSignal.timeout(5500) };
    let data;
    if (interval) {
      const response = await fetch(api + "/candles/" + chain + "/" + mint +
        "?res=" + interval + "&count=96&measure=price_usd", options);
      if (!response.ok) throw Error();
      const { candles } = await response.json();
      if (!Array.isArray(candles)) throw Error();
      data = { mint, interval, points: candles.filter(c => c.trades > 0 &&
        Number.isFinite(c.openTimeMs) && Number.isFinite(Number(c.close)) && Number(c.close) > 0)
        .map(c => [Math.floor(c.openTimeMs / 1000), Number(c.close)]) };
    } else {
      const response = await fetch(api + "/coins-v2/mints", { ...options, method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mints: [mint] }) });
      if (!response.ok) throw Error();
      const items = await response.json();
      const coin = items.find(c => c.mint === mint && c.chain_id === chain &&
        c.initialized && c.program === "pump");
      if (!coin) return res.status(404).json({ error: "Pump launch not indexed." });
      data = { mint, name: coin.name, symbol: coin.symbol, creator: coin.creator,
        createdAt: coin.created_timestamp, complete: coin.complete, quoteMint: coin.quote_mint,
        curve: coin.bonding_curve, pool: coin.pump_swap_pool, uri: coin.metadata_uri,
        marketCap: coin.usd_market_cap ?? coin.market_cap_usd, priceUsd: coin.price_usd,
        volume: coin.volume_24h_usd };
    }
    const ttl = interval === "1s" ? 1 : interval === "30s" ? 4 : 15;
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=" + ttl);
    return res.status(200).json(data);
  } catch {
    return res.status(503).json({ error: "Market feed temporarily unavailable." });
  }
}
