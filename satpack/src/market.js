import { esc, portraitPath, rows, safeHTTP, socialLink } from "./ui.js";
import { selectPair, quoteSymbol, curveStage } from "./market-pair.js";
import { cachedLaunchInfo, fetchLaunchInfo, pumpData } from "./pump-market.js";
import snapshot from "./launch-snapshot.json" with { type: "json" };
import { formatWBTC } from "./amounts.js";

const metadataCache = new Map();
// Public launch artwork mirrored under the immutable metadata URI.
const launchArt = new Map([
  ["https://ar-io.dev/UP2TYcphJJyMLC4yV_LIrvf5pxblSCrKnXlhGqgY9HI", "./launch-art/shiba.webp"],
  ["https://ar-io.dev/hG1bimdQqASeQAIwHAw5_PEKcl8yZ9EPfDA6PALNnOo", "./launch-art/ratoshi.webp"],
  ["https://ar-io.dev/LH_dkXy9hPBXDeI4KyFuZDiJ5KUeJJ4_l00kcBwtheA", "./launch-art/mleaf.png"],
  ["https://ar-io.dev/9e0U9yvXgp4gEK9ZXtzxqtB_vP7vJM5OYvGG4Ey0uQU", "./launch-art/satoshi.jpg"],
  ["https://ar-io.dev/8J9UHL927uY2xQoCdIBHjdMvj8OmqpEy5gyWdiWx2t4", "./launch-art/bitcat.webp"],
]);
function assetURL(s) {
  return typeof s === "string" && s.startsWith("ipfs://")
    ? safeHTTP("https://ipfs.io/ipfs/" + s.slice(7))
    : safeHTTP(s);
}

export function tokenMetadata(uri) {
  const url = assetURL(uri);
  if (!url) return Promise.resolve({});
  if (!metadataCache.has(url)) {
    const task = fetch(url, {
      signal: AbortSignal.timeout(7000),
      referrerPolicy: "no-referrer",
      credentials: "omit",
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Metadata unavailable");
        const data = await response.json();
        return {
          image: assetURL(data?.image),
          links: [
            ["Website", data?.website],
            ["X", data?.twitter],
            ["Telegram", data?.telegram],
          ]
            .map(([label, url]) => [label, safeHTTP(url)])
            .filter(([, url]) => url),
          description:
            typeof data?.description === "string"
              ? data.description.slice(0, 1000)
              : "",
        };
      })
      .catch(() => {
        metadataCache.delete(url);
        return {};
      });
    metadataCache.set(url, task);
  }
  return metadataCache.get(url);
}

function artImage(url) {
  return (
    '<img src="' +
    esc(url) +
    '" width="48" height="48" alt="" loading="lazy" referrerpolicy="no-referrer">'
  );
}

export function tokenMark(record, official = false) {
  const image = official ? "./brands/bitpack.png" : launchArt.get(record.uri);
  const source = !image && record.uri ? ' data-art-uri="' + esc(record.uri) + '"' : '';
  return '<span class="token-mark"' + source + '>' +
    (image ? artImage(image) : esc((record.symbol || record.name || "").slice(0, 2))) + '</span>';
}

const quotes = new Map();
for (const r of snapshot.records) {
  if (r.market?.baseToken?.address === r.mint) quotes.set(r.mint, { pair: r.market, until: 0 });
}
const recentQuotes = new Map();
try {
  for (const [mint, record] of JSON.parse(sessionStorage.getItem("bitpack.quotes.v1") || "[]"))
    if (Date.now() - record.at < 120000 && record.pair?.baseToken?.address === mint) {
      recentQuotes.set(mint, record);
      quotes.set(mint, { pair: record.pair, until: 0 });
    }
} catch {}
let featuredMint = null;
export function setOfficialQuote(mint, market) {
  if (featuredMint !== mint) {
    quotes.delete(featuredMint);
    quotes.delete(mint);
  }
  featuredMint = mint;
  if (market?.baseToken?.address !== mint || !market) return;
  const until = Number(market.observedAt) + 15000;
  if (Date.now() < until)
    quotes.set(mint, { until, result: Promise.resolve(market), pair: market });
}
function missingQuoteLabel(mint) {
  const entry = quotes.get(mint);
  if (!mint) return "TBA";
  return entry?.checked || entry?.pair ? "No data" : "Checking…";
}
export const cachedPair = (mint) => quotes.get(mint)?.pair;
export function liveMarket(mint) {
  const cached = quotes.get(mint);
  if (cached && Date.now() < cached.until) return cached.result;
  const official = mint === featuredMint;
  const entry = { until: Infinity, requestedAt: Date.now(), checked: cached?.checked, result: null, pair: cached?.pair };
  entry.result = fetch(
    "https://api.dexscreener.com/token-pairs/v1/solana/" + mint,
    { signal: AbortSignal.timeout(7000) },
  )
    .then(async (response) => {
      if (!response.ok) return null;
      return selectPair(await response.json(), mint, official);
    })
    .catch(() => null)
    .then(async (pair) => {
      if (!official) {
        const counts = pair?.txns?.h24;
        if (pair && pair.volume?.h24 == null && counts?.buys === 0 && counts.sells === 0)
          pair = { ...pair, volume: { ...pair.volume, h24: 0 } };
        if (pair?.marketCap == null || !(Number(pair.priceUsd) > 0) || pair?.volume?.h24 == null) {
          const info = await pumpData(mint).catch(() => null);
          if (info?.quoteMint === "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh" &&
              (info.marketCap != null || info.priceUsd != null || info.volume != null)) {
            pair = { ...pair, source: pair ? "mixed" : "pump.fun", baseToken: { address: mint, symbol: info.symbol },
              quoteToken: { address: info.quoteMint, symbol: "WBTC" }, marketCap: pair?.marketCap ?? (info.marketCap == null ? null : Number(info.marketCap)),
              priceUsd: Number(pair?.priceUsd) > 0 ? pair.priceUsd : info.priceUsd, volume: { ...pair?.volume, h24: pair?.volume?.h24 ?? info.volume } };
          }
        }
        if (pair && pair.liquidity?.usd == null && (pair.dexId === "pumpfun" || pair.source === "pump.fun" || pair.source === "mixed")) {
          const state = await import("./protocol.js").then(api => api.pumpLaunchState(mint)).catch(() => null);
          if (state && !state.complete && state.quoteMint === pair.quoteToken.address)
            pair.curveReserves = state.realQuoteUnits;
        }
      }
      entry.checked = true;
      entry.until = Date.now() + (pair ? 12000 : 5000);
      const previous = entry.pair;
      if (pair && previous && pair.quoteToken?.address === previous.quoteToken?.address &&
          (!pair.pairAddress || !previous.pairAddress || pair.pairAddress === previous.pairAddress)) {
        pair.marketCap ??= previous.marketCap;
        pair.priceUsd ??= previous.priceUsd;
        pair.volume = { ...pair.volume, h24: pair.volume?.h24 ?? previous.volume?.h24 };
      }
      if (pair && quotes.get(mint) === entry) {
        recentQuotes.delete(mint);
        recentQuotes.set(mint, { at: Date.now(), pair });
        if (recentQuotes.size > 100) recentQuotes.delete(recentQuotes.keys().next().value);
        try { sessionStorage.setItem("bitpack.quotes.v1", JSON.stringify([...recentQuotes])); } catch {}
      }
      entry.pair = pair || entry.pair || null;
      return entry.pair;
    });
  quotes.set(mint, entry);
  return entry.result;
}

export function needsQuote(mint) {
  const entry = quotes.get(mint);
  return !entry || Date.now() >= entry.until;
}
function validCap(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}
export function marketChanged(mint) {
  const entry = quotes.get(mint);
  if (entry && Number.isFinite(entry.until) && Date.now() - (entry.requestedAt || 0) >= 2000) entry.until = 0;
}
export function marketCapFor(r) {
  return validCap(quotes.get(r.mint)?.pair?.marketCap);
}
export function byMarketCap(a, b, ascending = false) {
  const x = marketCapFor(a),
    y = marketCapFor(b);
  if (x === null && y !== null) return 1;
  if (y === null && x !== null) return -1;
  if (x !== null && y !== null && x !== y) return ascending ? x - y : y - x;
  return b.at - a.at || a.name.localeCompare(b.name);
}
function officialFooter(testMint) {
  return '<div class="official-status"><span class="official-badge">Official token</span>' +
    (testMint ? " · Test CA" : "") + '</div>';
}
function marketCondition(quote, stage, mint) {
  const target = mint ? ' data-curve-mint="' + esc(mint) + '"' : "";
  return '<div class="market-condition"' + target + '><span class="chip">' + esc(quote) +
    '</span><small>' + esc(stage) + '</small></div>';
}
export function officialCard({ mint, record, person, testMint = false } = {}) {
  const footer = officialFooter(Boolean(mint) && testMint);
  if (mint && record) return launchCard(record, person, footer);
  const quote = mint ? quotes.get(mint)?.pair : null;
  const info = cachedLaunchInfo(mint);
  return (
    '<a class="market-card official-card" href="#/official">' +
    '<div class="token-heading"><span class="token-mark">' +
    artImage("./brands/bitpack.png") +
    '</span><div class="boardname"><b>BitPack</b>' +
    (mint ? '<small data-official-symbol>' + (quote?.baseToken?.symbol ? "$" + esc(quote.baseToken.symbol) : "") + "</small>" : "") +
    "</div></div>" +
    '<dl class="market-stats"' + (mint ? ' data-quote-mint="' + esc(mint) + '"' : '') + '>' +
    quoteStats(quote?.marketCap, quote?.priceUsd, quote?.volume?.h24, missingQuoteLabel(mint)) + "</dl>" +
    marketCondition(quoteSymbol(info, quote) || (mint ? "TBA" : "SOL"),
      curveStage(info?.complete) || (mint ? "TBA" : "Trading pair"), mint) +
    footer +
    "</a>"
  );
}
function quoteStats(cap, price, volume, placeholder) {
  return (
    '<div class="cap-stat"><dt>Market cap</dt><dd class="row-cap">' +
    (validCap(cap) === null ? placeholder : usd(cap)) +
    "</dd></div><div><dt>Price</dt><dd>" +
    (price == null ? placeholder : usd(price)) +
    "</dd></div><div><dt>24h volume</dt><dd>" +
    (volume == null ? placeholder : usd(volume)) +
    "</dd></div>"
  );
}
export function launchCard(r, person, officialFooterHtml = "", weekly = "") {
  const pair = quotes.get(r.mint)?.pair;
  return (
    '<a class="market-card' +
    (officialFooterHtml ? " official-card" : "") +
    '" href="#/coin/' + esc(r.signature) + (weekly ? "?view=weekly" : "") +
    '">' +
    '<div class="token-heading">' + tokenMark(r, Boolean(officialFooterHtml)) + '<div class="boardname"><b>' +
    esc(r.name) +
    "</b><small>$" +
    esc(r.symbol) +
    "</small>" +
    "</div></div>" +
    '<dl class="market-stats" data-quote-mint="' + esc(r.mint) + '">' +
    quoteStats(
      marketCapFor(r),
      pair?.priceUsd,
      pair?.volume?.h24,
      missingQuoteLabel(r.mint),
    ) +
    "</dl>" +
    (weekly ? '<div class="weekly-card"><small>WBTC delivered · 7d</small><b>'+esc(weekly)+'</b></div>' : "") +
    marketCondition("WBTC", curveStage(r.complete) || "TBA", officialFooterHtml ? r.mint : null) +
    '<div class="card-recipient"><img src="./' +
    esc(portraitPath(person)) +
    '" width="20" height="20" alt="" loading="lazy">' +
    "<span>" +
    esc(person.name) +
    "</span></div>" + officialFooterHtml + "</a>"
  );
}

export function hydrateLaunchCards() {
  for (const condition of document.querySelectorAll("[data-curve-mint]")) {
    const mint = condition.dataset.curveMint;
    fetchLaunchInfo(mint).then(info => {
      if (!condition.isConnected || mint !== featuredMint) return;
      const symbol = quoteSymbol(info, cachedPair(mint));
      const stage = curveStage(info?.complete);
      if (symbol) condition.querySelector(".chip").textContent = symbol;
      if (stage) condition.querySelector("small").textContent = stage;
    });
  }
  for (const el of document.querySelectorAll("[data-quote-mint]")) {
    const mint = el.dataset.quoteMint;
    liveMarket(mint).then((pair) => {
      if (el.isConnected && pair === cachedPair(mint)) {
        el.innerHTML = quoteStats(
          pair?.marketCap,
          pair?.priceUsd,
          pair?.volume?.h24,
          missingQuoteLabel(mint),
        );
        if (!pair) return;
        const symbol = el.closest(".official-card")?.querySelector("[data-official-symbol]");
        if (symbol && pair.baseToken?.symbol) symbol.textContent = "$" + pair.baseToken.symbol;
        const chip = el.closest(".official-card")?.querySelector("[data-curve-mint] .chip");
        const asset = chip && quoteSymbol(cachedLaunchInfo(mint), pair);
        if (asset) chip.textContent = asset;
      }
    });
  }
  for (const el of document.querySelectorAll("[data-art-uri]")) {
    if (el.dataset.artPending) continue;
    const uri = el.dataset.artUri;
    el.dataset.artPending = "1";
    tokenMetadata(uri).then((meta) => {
      if (el.isConnected && meta.image) {
        const image = new Image(48, 48);
        image.alt = "";
        image.referrerPolicy = "no-referrer";
        image.onload = () => {
          if (el.isConnected) {
            el.replaceChildren(image);
            el.removeAttribute("data-art-uri");
          }
          delete el.dataset.artPending;
        };
        image.onerror = () => { delete el.dataset.artPending; };
        image.src = meta.image;
      } else delete el.dataset.artPending;
    });
  }
}

const usd = (n) =>
  n != null && Number.isFinite(Number(n))
    ? "$" + Number(n).toLocaleString("en", { maximumSignificantDigits: 5 })
    : "Unavailable";

export function marketPanel(meta, pair) {
  const stats = pair
    ? rows([
        ["Market cap", usd(validCap(pair.marketCap))],
        ["Price", usd(pair.priceUsd)],
        pair.liquidity?.usd == null && pair.curveReserves != null
          ? ["Curve reserves", formatWBTC(pair.curveReserves) + " WBTC"]
          : ["Pool liquidity", usd(pair.liquidity?.usd)],
        ["24h volume", usd(pair.volume?.h24)],
      ]) +
      '<small class="note">' +
      (pair.source === "mixed" ? "Market data from pump.fun and Dexscreener · WBTC pair"
        : pair.source === "pump.fun" ? "Market data from pump.fun"
        : "Market data from Dexscreener · " + esc(pair.quoteToken?.symbol || "WBTC") + " pair") +
      "</small>"
    : '<p class="note">Market data is not available yet. Prices and volume refresh automatically.</p>';
  return (
    '<aside class="panel coin-market"><h2>Market overview</h2>' +
    stats +
    (meta.description
      ? '<p class="asset-description">' + esc(meta.description) + "</p>"
      : "") +
    (meta.links?.length
      ? '<div class="links">' +
        meta.links.map(([label, url]) => socialLink(label.toLowerCase(), url, label)).join("") +
        "</div>"
      : "") +
    "</aside>"
  );
}
