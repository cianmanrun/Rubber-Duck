import { liveMarket } from "./market.js";

export const windows = { "1H": 3600, "6H": 21600, "24H": 86400 };
const history = new Map();

export function previewHistory(r) {
  let seed =
    Array.from(r.slug).reduce(
      (v, c) => (Math.imul(v, 31) + c.charCodeAt(0)) | 0,
      7,
    ) >>> 0;
  let level = 1;
  const points = [];
  for (let i = 0; i <= 288; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    level *= Math.exp((seed / 4294967296 - 0.49) * 0.055);
    points.push([r.at + i * 300, level]);
  }
  for (const point of points) point[1] = (point[1] / level) * r.priceUsd;
  return {
    points,
    unit: "USD",
    source: "Simulated prices · first 24h after launch",
    end: r.at + 86400,
  };
}
function clean(points) {
  const byTime = new Map();
  for (const [t, p] of points)
    if (Number.isFinite(t) && t > 0 && Number.isFinite(p) && p > 0)
      byTime.set(t, p);
  return [...byTime].sort((a, b) => a[0] - b[0]);
}
async function candles(mint, pool) {
  const url = new URL(
    "https://api.geckoterminal.com/api/v2/networks/solana/pools/" +
      encodeURIComponent(pool) +
      "/ohlcv/minute",
  );
  url.search = new URLSearchParams({
    aggregate: "5",
    limit: "300",
    currency: "usd",
    token: mint,
  }).toString();
  const res = await fetch(url, {
    signal: AbortSignal.timeout(6500),
    credentials: "omit",
  });
  if (!res.ok) return [];
  const json = await res.json();
  const list = json.data?.attributes?.ohlcv_list;
  return Array.isArray(list)
    ? clean(
        list
          .filter((row) => Array.isArray(row) && row.length >= 5)
          .map((row) => [row[0], row[4]]),
      )
    : [];
}
export function liveHistory(mint) {
  const last = history.get(mint);
  if (last && Date.now() < last.until) return last.promise;
  const state = { until: Date.now() + 60000, series: last?.series };
  state.promise = (async () => {
    const pair = await liveMarket(mint);
    const end = Math.floor(Date.now() / 1000);
    const inWindow = (p) => p[0] >= end - 86400 && p[0] <= end;
    const pool = pair?.pairAddress;
    const bars = pool
      ? (await candles(mint, pool).catch(() => [])).filter(inWindow)
      : [];
    if (bars.length > 1)
      return {
        points: bars,
        unit: "USD",
        source: "GeckoTerminal · 5-minute closing prices",
        end,
      };
    const onchain = await import("./chain-prices.js")
      .then((api) => api.chainPrices(mint, pool))
      .catch(() => []);
    const points = clean(onchain).filter(inWindow);
    const merge = (unit, fresh) =>
      clean([
        ...(last?.series?.unit === unit ? last.series.points : []),
        ...fresh,
      ]).filter(inWindow);
    if (points.length)
      return {
        points: merge("WBTC", points),
        unit: "WBTC",
        source: "Solana · confirmed WBTC market observations",
        end,
      };
    const usd = Number(pair?.priceUsd);
    if (bars.length || usd > 0)
      return {
        points: merge("USD", [...bars, ...(usd > 0 ? [[end, usd]] : [])]),
        unit: "USD",
        source: "WBTC pool · observed USD prices",
        end,
      };
    if (last?.series?.points.length)
      return {
        ...last.series,
        points: last.series.points.filter(inWindow),
        end,
      };
    return {
      points: [],
      unit: "USD",
      source: "Waiting for confirmed market prices",
      end,
    };
  })().then((series) => {
    state.series = series;
    return series;
  });
  history.set(mint, state);
  return state.promise;
}
