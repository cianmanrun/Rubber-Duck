import { esc, rows, safeHTTP } from "./ui.js";

const metadataCache = new Map();
const previewArt = (coin) => "./preview-art/" + coin.slug + ".png";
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
function quoteLine(cap, price, volume) {
  return (
    '<b class="row-cap">Market cap ' +
    (validCap(cap) === null ? "—" : usd(cap)) +
    "</b><small>Price " +
    (price == null ? "—" : usd(price)) +
    "</small><small>24h vol. " +
    (volume == null ? "—" : usd(volume)) +
    "</small>"
  );
}
export function launchRow(r, person) {
  const demo = Boolean(r.slug);
  const pair = demo ? null : quotes.get(r.mint)?.pair;
  const art = demo ? artImage(previewArt(r)) : esc(r.symbol.slice(0, 2));
  return (
    '<a class="record market-record" href="#/' +
    (demo ? "preview/" + r.slug : "coin/" + r.signature) +
    '">' +
    '<span class="token-mark"' +
    (!demo && r.uri ? ' data-art-uri="' + esc(r.uri) + '"' : "") +
    ">" +
    art +
    "</span>" +
    '<div class="boardname"><b>' +
    esc(r.name) +
    '</b> <span class="monoSmall">$' +
    esc(r.symbol) +
    "</span><small>" +
    esc(person.name) +
    "</small></div>" +
    '<div class="row-quote"' +
    (demo ? "" : ' data-quote-mint="' + esc(r.mint) + '"') +
    ">" +
    quoteLine(
      marketCapFor(r),
      demo ? r.priceUsd : pair?.priceUsd,
      demo ? r.volume24h : pair?.volume?.h24,
    ) +
    "</div>" +
    '<div class="market-stage"><span class="chip">WBTC pair</span><small>' +
    (r.complete ? "Curve completed" : "Bonding curve") +
    "</small></div></a>"
  );
}

export function hydrateLaunchRows() {
  for (const el of document.querySelectorAll("[data-quote-mint]")) {
    const mint = el.dataset.quoteMint;
    el.removeAttribute("data-quote-mint");
    liveMarket(mint).then((pair) => {
      if (pair && el.isConnected)
        el.innerHTML = quoteLine(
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
  const image = demo ? previewArt(r) : meta.image;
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
    : "";
  return (
    '<div class="panel coin-market"><div class="ident">' +
    (image ? '<span class="token-mark">' + artImage(image) + "</span>" : "") +
    "<div><b>" +
    esc(r.name) +
    "</b><p>" +
    esc(meta.description || "") +
    "</p></div></div>" +
    stats +
    "</div>"
  );
}
