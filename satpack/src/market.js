import { esc, portraitPath, rows, safeHTTP, out } from "./ui.js";

const metadataCache = new Map();
export const previewArt = (coin) => "./preview-art/" + coin.slug + ".png";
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

const quotes = new Map();
export function liveMarket(mint) {
  const cached = quotes.get(mint);
  if (cached && Date.now() < cached.until) return cached.result;
  const entry = { until: Date.now() + 60000, result: null, pair: undefined };
  entry.result = fetch(
    "https://api.dexscreener.com/token-pairs/v1/solana/" + mint,
    { signal: AbortSignal.timeout(7000) },
  )
    .then(async (response) => {
      if (!response.ok) return null;
      const pairs = await response.json();
      if (!Array.isArray(pairs)) return null;
      const eligible = pairs.filter(
        (p) =>
          p.baseToken?.address === mint &&
          p.quoteToken?.address ===
            "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
      );
      return (
        eligible.sort(
          (a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0),
        )[0] || null
      );
    })
    .catch(() => null)
    .then((pair) => {
      entry.pair = pair;
      return pair;
    });
  quotes.set(mint, entry);
  return entry.result;
}

export function needsQuote(mint) {
  const entry = quotes.get(mint);
  return !entry || entry.pair === undefined || Date.now() >= entry.until;
}
function validCap(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}
export function marketCapFor(r) {
  return validCap(
    r.slug ? r.marketCapUsd : quotes.get(r.mint)?.pair?.marketCap,
  );
}
export function byMarketCap(a, b, ascending = false) {
  const x = marketCapFor(a),
    y = marketCapFor(b);
  if (x === null && y !== null) return 1;
  if (y === null && x !== null) return -1;
  if (x !== null && y !== null && x !== y) return ascending ? x - y : y - x;
  return b.at - a.at || a.name.localeCompare(b.name);
}
const officialBadge = '<span class="official-badge">Official token</span>';
export function officialCard(mint, record, person) {
  if (record) return launchCard(record, person, true);
  const start = '<a class="market-card official-card" href="#/official">';
  const quote = mint ? quotes.get(mint)?.pair : null;
  return (
    start +
    '<div class="token-heading"><span class="token-mark">' +
    artImage("./brands/bitpack.png") +
    '</span><div class="boardname"><b>BitPack</b>' +
    officialBadge +
    "</div></div>" +
    (mint
      ? '<dl class="market-stats" data-quote-mint="' +
        esc(mint) +
        '">' +
        quoteStats(quote?.marketCap, quote?.priceUsd, quote?.volume?.h24) +
        "</dl>"
      : '<dl class="market-stats"><div class="cap-stat"><dt>Contract address</dt><dd class="row-cap">TBA</dd></div></dl>') +
    '<div class="official-status">' +
    (mint ? "View token market" : "Awaiting the official contract address.") +
    "</div>" +
    "</a>"
  );
}
function quoteStats(cap, price, volume) {
  return (
    '<div class="cap-stat"><dt>Market cap</dt><dd class="row-cap">' +
    (validCap(cap) === null ? "—" : usd(cap)) +
    "</dd></div><div><dt>Price</dt><dd>" +
    (price == null ? "—" : usd(price)) +
    "</dd></div><div><dt>24h volume</dt><dd>" +
    (volume == null ? "—" : usd(volume)) +
    "</dd></div>"
  );
}
export function launchCard(r, person, official = false) {
  const demo = Boolean(r.slug);
  const pair = demo ? null : quotes.get(r.mint)?.pair;
  const artwork = official ? "./brands/bitpack.png" : demo ? previewArt(r) : "";
  const art = artwork ? artImage(artwork) : esc(r.symbol.slice(0, 2));
  return (
    '<a class="market-card' +
    (official ? " official-card" : "") +
    '" href="#/' +
    (demo ? "preview/" + r.slug : "coin/" + r.signature) +
    '">' +
    '<div class="token-heading"><span class="token-mark"' +
    (!artwork && r.uri ? ' data-art-uri="' + esc(r.uri) + '"' : "") +
    ">" +
    art +
    '</span><div class="boardname"><b>' +
    esc(r.name) +
    "</b><small>$" +
    esc(r.symbol) +
    "</small>" +
    (official ? officialBadge : "") +
    "</div></div>" +
    '<dl class="market-stats"' +
    (demo ? "" : ' data-quote-mint="' + esc(r.mint) + '"') +
    ">" +
    quoteStats(
      marketCapFor(r),
      demo ? r.priceUsd : pair?.priceUsd,
      demo ? r.volume24h : pair?.volume?.h24,
    ) +
    "</dl>" +
    '<div class="market-condition"><span class="chip">WBTC</span><small>' +
    (r.complete ? "Curve completed" : "Bonding curve") +
    "</small></div>" +
    '<div class="card-recipient"><img src="./' +
    esc(portraitPath(person)) +
    '" width="20" height="20" alt="" loading="lazy">' +
    "<span>" +
    esc(person.name) +
    "</span></div></a>"
  );
}

export function hydrateLaunchCards() {
  for (const el of document.querySelectorAll("[data-quote-mint]")) {
    const mint = el.dataset.quoteMint;
    el.removeAttribute("data-quote-mint");
    liveMarket(mint).then((pair) => {
      if (pair && el.isConnected)
        el.innerHTML = quoteStats(
          pair.marketCap,
          pair.priceUsd,
          pair.volume?.h24,
        );
    });
  }
  for (const el of document.querySelectorAll("[data-art-uri]")) {
    const uri = el.dataset.artUri;
    el.removeAttribute("data-art-uri");
    tokenMetadata(uri).then((meta) => {
      if (el.isConnected && meta.image) {
        const image = new Image(48, 48);
        image.alt = "";
        image.referrerPolicy = "no-referrer";
        image.onload = () => {
          if (el.isConnected) el.replaceChildren(image);
        };
        image.src = meta.image;
      }
    });
  }
}

const usd = (n) =>
  n != null && Number.isFinite(Number(n))
    ? "$" + Number(n).toLocaleString("en", { maximumSignificantDigits: 5 })
    : "Unavailable";

export function marketPanel(r, meta, pair) {
  const demo = Boolean(r.slug);

  const stats = pair
    ? rows([
        ["Market cap", usd(validCap(pair.marketCap))],
        ["Price", usd(pair.priceUsd)],
        [
          "Pool liquidity",
          demo && !r.complete ? "On bonding curve" : usd(pair.liquidity?.usd),
        ],
        ["24h volume", usd(pair.volume?.h24)],
      ]) +
      '<small class="note">' +
      (demo
        ? "Simulated market data · WBTC pair"
        : "Market data from Dexscreener · WBTC pair") +
      "</small>"
    : '<p class="note">Awaiting indexed WBTC market data.</p>';
  return (
    '<aside class="panel coin-market"><h2>Market overview</h2>' +
    stats +
    (meta.description
      ? '<p class="asset-description">' + esc(meta.description) + "</p>"
      : "") +
    (meta.links?.length
      ? '<div class="links">' +
        meta.links.map(([label, url]) => out(url, label)).join("") +
        "</div>"
      : "") +
    "</aside>"
  );
}
