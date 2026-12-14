import people from "../public/people.json";
import { creatorFeePercent } from "./amounts.js";
import { guide } from "./guide.js";
import { home } from "./home.js";
import { refreshImpact, impactBoardFailed } from "./impact-panel.js";
import { mountWalletPicker } from "./wallet-picker.js";
import "./home-carousel.js";
import "./price-chart.js";
import {
  previewLedger,
  previewsFor,
  rewardAmount,
  vaultDirectoryRow,
} from "./preview-ledger.js";
import previews from "./market-preview.json";
import {
  launchCard,
  liveMarket,
  cachedPair,
  setOfficialQuote,
  byMarketCap,
  officialCard,
  previewArt,
  needsQuote,
  marketPanel,
  hydrateLaunchCards,
  tokenMetadata,
} from "./market.js";
import { mountProjectBar, officialMint, officialMarket, mintPublished } from "./project-bar.js";
import { pumpData } from "./pump-market.js";
import { groups, personCard, roleText, workPanel, identityPanel } from "./directory.js";
import {
  esc,
  personSocials,
  out,
  btn,
  heading,
  personLink,
  vaultLink,
  avatar,
  rows,
  empty,
  short,
  shortDate,
  safeHTTP,
} from "./ui.js";
const $ = (s) => document.querySelector(s),
  base = "#/",
  protocol = () => import("./protocol.js");
mountProjectBar($("#project-bar"), toast);
// Pump derives each reward vault from the account's stable numeric GitHub ID.
const rewardRecipients = people.filter((person) => person.id);
let records = [],
  next = null,
  boardState = "loading",
  balances = null,
  balError = false,
  wallet = null,
  token = 0,
  refreshJob,
  detail = null;

function frame(route) {
  const active = {
    contributor: "contributors", vault: "vaults", coin: "launches",
    preview: "launches", official: "launches",
  }[route] || route;
  const href = active === "home" ? "#/" : "#/" + active;
  for (const link of document.querySelectorAll("#sidebar nav a, #tabs a")) {
    const selected = link.hash === href;
    link.classList.toggle("on", selected);
    if (selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const label of document.querySelectorAll(".wallet span"))
    label.textContent = wallet?.publicKey ? short(wallet.publicKey.toString()) : "Connect wallet";
}
export function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("on"), 4000);
}
const walletDialog = mountWalletPicker((provider) => {
  wallet = provider;
  frame(current()[0]);
  window.dispatchEvent(new Event("bitpack-wallet"));
});
function current() {
  let path = location.hash.replace(/^#\/?/, "").split("?")[0];
  return (path || "home").split("/");
}
const cardFor = (r) =>
  launchCard(
    r,
    people.find((p) => p.id === r.id),
  );
function launchCards(data, pin = "") {
  return (
    '<div class="launch-collection"><div class="launch-grid">' +
    pin +
    data.map(cardFor).join("") +
    "</div></div>"
  );
}
const previewNote =
  '<p class="preview-note"><b>Market preview</b> · Simulated projects and prices.</p>';
function pinnedCard() {
  const record = officialMint
    ? records.find((r) => r.mint === officialMint)
    : null;
  return officialCard({
    mint: officialMint, record, testMint: Boolean(officialMint) && !mintPublished,
    person: record && people.find((p) => p.id === record.id),
  });
}
let homeRevision = 0;
function updateHomeMarket(refreshSort = true) {
  const carousel = $("home-market");
  if (!carousel) return;
  const rev = ++homeRevision;
  const demo = !records.length;
  const candidates = (demo ? previews : records).filter(
    (r) => !officialMint || r.mint !== officialMint,
  );
  const selection = [...candidates].sort(byMarketCap).slice(0, 9);
  carousel.setCards(pinnedCard() + selection.map(cardFor).join(""), demo);
  if (!demo && refreshSort) {
    const pending = candidates.filter((r) => needsQuote(r.mint));
    if (pending.length)
      Promise.all(pending.map((r) => liveMarket(r.mint))).then(() => {
        if (rev === homeRevision && carousel.isConnected)
          updateHomeMarket(false);
      });
  }
  hydrateLaunchCards();
}
function blankBoard() {
  return boardState === "error"
    ? empty(
        "The launch board is temporarily unavailable.",
        "The mainnet RPC did not return launch records.",
        '<button class="btn lineb" data-refresh>Retry</button>',
      )
    : boardState === "loading"
      ? empty(
          "Checking the launch board…",
          "Reading confirmed mainnet records.",
        )
      : empty(
          "The first pack starts here.",
          "Confirmed BitPack launches appear here with their contributor and reward vault.",
          btn("#/create", "Create a coin"),
        );
}
const inputSearch = (ph, sorts) =>
  '<div class="toolbar"><input type="search" aria-label="' +
  ph +
  '" placeholder="' +
  ph +
  '" id="search"><select id="sort" aria-label="Sort">' +
  sorts
    .map(([v, s]) => '<option value="' + v + '">' + s + "</option>")
    .join("") +
  "</select></div>";
let directoryGroup = "all";
function directory(v) {
  const members = v ? rewardRecipients : people;
  const wanted = new URLSearchParams(location.hash.split("?")[1]).get("group");
  directoryGroup = Object.hasOwn(groups, wanted) ? wanted : "all";
  return (
    heading(
      v ? "Reward ledger" : "Contributor directory",
      v ? "Reward vaults." : "Meet the contributors.",
      v
        ? "Each recipient below has one GitHub-linked reward vault. Projects that select the same person share that destination."
        : "Choose a contributor with a listed GitHub account to pair a launch with their reward vault. X links open contributors’ public profiles.",
    ) +
    '<div class="people-filters" aria-label="Support direction">' +
    Object.entries({ all: "Everyone", ...groups })
      .map(([key, label]) => {
        const count =
          key === "all"
            ? members.length
            : members.filter((p) => p.groups.includes(key)).length;
        return (
          '<button type="button" data-people-group="' +
          key +
          '" aria-pressed="' +
          (key === directoryGroup) +
          '">' +
          esc(label) +
          " <small>" +
          count +
          "</small></button>"
        );
      })
      .join("") +
    "</div>" +
    inputSearch("Search name or GitHub handle", [
      ["featured", "Featured first"],
      ["name", "Name A–Z"],
    ]) +
    '<div id="results"></div>'
  );
}
function renderDirectory(v) {
  const q = ($("#search")?.value || "").trim().toLowerCase(),
    a = (v ? rewardRecipients : people).filter(
      (p) =>
        (directoryGroup === "all" || p.groups.includes(directoryGroup)) &&
        [p.name, p.login, roleText(p), ...p.groups.map((k) => groups[k])]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
  if ($("#sort")?.value === "name")
    a.sort((a, b) => a.name.localeCompare(b.name));
  $("#results").innerHTML = a.length
    ? v
      ? a
          .map((p) =>
            vaultDirectoryRow(p, vaultLink(p, directoryGroup), balanceText(p)),
          )
          .join("")
      : '<div class="cards">' +
        a.map((p) => personCard(p, directoryGroup)).join("") +
        "</div>"
    : empty("No matches.", "Try another name or GitHub handle.");
}
function balanceText(p) {
  return balances
    ? balances[p.id] + " WBTC"
    : balError
      ? "Balance unavailable"
      : "Reading balance…";
}
function boardPage() {
  return (
    heading(
      "Launch board",
      "Explore launches.",
      "Inspect a coin’s mint, WBTC market, contributor and permanent creator-fee allocation.",
    ) +
    '<nav class="market-views" aria-label="Launch records"><a href="#/launches?view=live" data-board-view="live">Onchain launches</a>' +
    '<a href="#/launches?view=preview" data-board-view="preview">Market preview <small>' +
    previews.length +
    "</small></a></nav>" +
    inputSearch("Search coin, ticker, mint or contributor", [
      ["cap-desc", "Market cap: high to low"],
      ["cap-asc", "Market cap: low to high"],
      ["new", "Newest first"],
      ["old", "Oldest first"],
      ["name", "Name A–Z"],
    ]) +
    '<div id="results"></div>'
  );
}
let boardRevision = 0;
function showBoard(refreshSort = true) {
  const revision = ++boardRevision;
  const order = $("#sort").value;
  const q = ($("#search")?.value || "").trim().toLowerCase();
  const view = new URLSearchParams(location.hash.split("?")[1]).get("view");
  const demo = view === "preview" || (view !== "live" && !records.length);
  for (const link of document.querySelectorAll("[data-board-view]")) {
    if (link.dataset.boardView === (demo ? "preview" : "live"))
      link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const source = (demo ? previews : records).filter(
    (r) => !officialMint || r.mint !== officialMint,
  );
  const sorted = source
    .filter((r) => {
      const p = people.find((p) => p.id === r.id);
      return [r.name, r.symbol, r.mint, p.name, p.login]
        .join(" ")
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => {
      if (order === "name") return a.name.localeCompare(b.name);
      if (order === "old") return a.at - b.at;
      if (order === "cap-desc" || order === "cap-asc")
        return byMarketCap(a, b, order === "cap-asc");
      return b.at - a.at || a.name.localeCompare(b.name);
    });
  $("#results").innerHTML =
    (demo ? previewNote : "") +
    launchCards(sorted, pinnedCard()) +
    (!sorted.length
      ? q
        ? empty("No matching launches.", "Try a different search.")
        : !demo && !records.length
          ? blankBoard()
          : ""
      : "") +
    (!demo && next
      ? '<button class="btn lineb" data-older>Load older launches</button>'
      : "");
  if (!demo && refreshSort && order.startsWith("cap-")) {
    const pending = sorted.filter((r) => needsQuote(r.mint));
    if (pending.length)
      Promise.all(pending.map((r) => liveMarket(r.mint))).then(() => {
        if (
          revision === boardRevision &&
          current()[0] === "launches" &&
          $("#results")
        )
          showBoard(false);
      });
  }
  hydrateLaunchCards();
}
async function profile(p, isVault) {
  const group = new URLSearchParams(location.hash.split("?")[1]).get("group");
  if (!p.id)
    return (
      '<header class="intro">' + avatar(p) + "<h1>" + esc(p.name) +
      '.</h1><p class="labels">' + esc(roleText(p)) + "</p>" +
      personSocials(p) + '</header><div class="workspace">' +
      workPanel(p) + '<div>' + identityPanel(p) +
      '<article class="panel"><h2>Reward vault</h2><p>Reward pairing becomes available when a GitHub account is listed for this contributor.</p></article></div></div>'
    );
  const api = await protocol();
  const address = api.vault(p.id).toBase58(),
    ata = api.quoteAccount(p.id).toBase58();
  const links = personSocials(p);
  const projects = records.filter((r) => r.id === p.id);
  const fresh =
    '<span data-balance="' + p.id + '">' + balanceText(p) + "</span>";
  const profileHero =
    '<header class="intro">' +
    avatar(p) +
    "<h1>" +
    esc(p.name) +
    (isVault ? "’s vault." : ".") +
    '</h1><div class="links"><span class="monoSmall">@' +
    esc(p.login) +
    "</span>" +
    links +
    '</div><p class="labels">' +
    esc(roleText(p)) +
    "</p>" +
    '<div class="actions">' +
    btn(
      "#/create?contributor=" +
        p.login +
        (p.groups.includes(group) ? "&group=" + group : ""),
      "Launch for " + p.name.split(" ")[0],
      true,
    ) +
    (isVault
      ? btn(personLink(p, group), "Contributor profile")
      : btn(vaultLink(p, group), "View reward vault")) +
    "</div></header>";
  const examples = previewsFor(p.id).sort(byMarketCap);
  const simulatedLaunches = examples.length
    ? '<section class="panel recipient-previews"><h2>Simulated launches</h2>' +
      launchCards(examples) +
      "</section>"
    : "";
  const work = workPanel(p);
  const vaultPanel =
    '<div class="panel"><h2>WBTC reward vault</h2>' +
    rows([
      ["Settlement", "Solana mainnet"],
      ["Onchain balance", fresh],
      ["Identity", "GitHub #" + p.id],
      ["Creator allocation", "100% per paired coin"],
    ]) +
    '<p class="note">This balance is the WBTC currently held by the Pump social vault. Fees still on a curve or in a pool appear after distribution. The address can also receive rewards from other Pump projects.</p></div>';
  const pubkeys =
    '<div class="panel"><h2>Onchain addresses</h2>' +
    [
      ["Social reward vault", address],
      ["WBTC token account", ata],
      ["WBTC quote mint", api.WBTC.toBase58()],
    ]
      .map(
        ([l, k]) =>
          "<h3>" +
          l +
          '</h3><p class="code address">' +
          esc(k) +
          "</p>" +
          out("https://solscan.io/account/" + k, "Inspect account"),
      )
      .join("") +
    "</div>";
  const claim =
    '<div class="panel"><h2>Claim creator rewards</h2><p>Sign in to pump.fun, open Rewards, and link the GitHub account <b>@' +
    esc(p.login) +
    '</b> under Manage accounts. Review the eligible balance and receiving wallet in Pump before confirming.</p><div class="actions">' +
    out("https://pump.fun/rewards", "Open Pump Rewards") +
    "</div></div>";
  return (
    profileHero +
    '<div class="workspace"><div>' +
    simulatedLaunches +
    (isVault ? previewLedger(p) + pubkeys : work) +
    '<div class="panel"><h2>Confirmed launches</h2><div data-person-board="' +
    p.id +
    '">' +
    (projects.length ? launchCards(projects) : personEmpty()) +
    "</div></div></div><div>" +
    vaultPanel +
    (isVault ? claim : identityPanel(p)) +
    "</div></div>"
  );
}
const personEmpty = () =>
  boardState === "ready"
    ? '<p class="note">No confirmed BitPack launches in the loaded records.</p>'
    : boardState === "error"
      ? '<p class="note">Launch records are temporarily unavailable.</p>'
      : '<p class="note">Checking public launch records…</p>';
async function coin(sig) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(sig))
    return empty("Unknown launch.", "Open a confirmed launch from the board.");
  const a =
    records.find((r) => r.signature === sig) ||
    (await (await protocol()).loadRecord(sig, people));
  if (!a)
    return empty(
      "Launch could not be verified.",
      "Inspect the signature or return to the launch board.",
    );
  detail = a;
  return coinPage(a);
}
function tokenHeader(a, subtitle) {
  const demo = Boolean(a.slug);
  const image = demo ? previewArt(a) : a.official ? "./brands/bitpack.png" : "";
  return (
    '<header class="intro token-intro"><span class="kicker">' +
    (demo
      ? "Simulated launch · Market preview"
      : a.official
        ? "Official token"
        : "Confirmed BitPack launch") +
    '</span><div class="coin-title"><span class="token-mark"' +
    (!image && a.uri ? ' data-art-uri="' + esc(a.uri) + '"' : "") +
    ">" +
    (image
      ? '<img src="' + esc(image) + '" alt="">'
      : esc((a.symbol || a.name).slice(0, 2))) +
    "</span><div><h1>" +
    esc(a.name) +
    "</h1><p>" +
    esc(subtitle) +
    "</p></div></div></header>"
  );
}
function tradeStrip(a, canTrade) {
  return (
    '<div class="trade-strip"><div class="coin-ca"><b>CA</b>' +
    (a.mint
      ? "<code>" +
        esc(a.mint) +
        '</code><button type="button" class="textlink" data-copy-mint="' +
        esc(a.mint) +
        '" aria-label="Copy mint address">Copy</button>'
      : "<span>" +
        (a.slug ? "Preview only · No mainnet mint" : "TBA") +
        "</span>") +
    "</div>" +
    (canTrade
      ? '<a class="btn duckb" href="https://pump.fun/coin/' +
        esc(a.mint) +
        '" target="_blank" rel="noopener noreferrer">Trade on pump.fun</a>'
      : '<button type="button" class="btn lineb" disabled title="Available for a confirmed pump.fun mint">Trade on pump.fun</button>') +
    "</div>"
  );
}
function chartAndMarket(a, media) {
  const chart = a.slug || a.mint ? '<price-chart class="panel" ' +
    (a.slug ? 'data-preview="' + esc(a.slug) : 'data-mint="' + esc(a.mint)) +
    '"></price-chart>' :
    '<section class="panel"><h2>Price chart</h2><p class="chart-empty">Price history will appear with the first confirmed trades.</p></section>';
  return '<div class="detail-market">' + chart + media + '</div>';
}
function detailPage(a, subtitle, trade, media, sections) {
  return '<article class="token-detail"><div class="detail-head"><div data-token-header>' +
    tokenHeader(a, subtitle) + '</div><div data-token-trade>' + trade + "</div></div>" +
    chartAndMarket(a, media) + '<div class="detail-records">' + sections + "</div></article>";
}

const solMint = "So11111111111111111111111111111111111111112";
const wbtcMint = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const launchInfo = new Map();
function fetchLaunchInfo(mint) {
  const previous = launchInfo.get(mint);
  if (previous && Date.now() < previous.until) return previous.promise;
  const entry = { until: Infinity, value: previous?.value };
  entry.promise = pumpData(mint).catch(() => null).then(async data => {
    if (!data && !entry.value) {
      const state = await protocol().then(api => api.pumpLaunchState(mint)).catch(() => null);
      if (state) data = state;
    }
    entry.value = data || entry.value;
    entry.until = Date.now() + (data?.name ? 60000 : 10000);
    return entry.value;
  });
  launchInfo.set(mint, entry);
  return entry.promise;
}
function assetLink(address, token = false) {
  return out("https://solscan.io/" + (token ? "token/" : "account/") + address, short(address));
}
function officialDetails(mint, info, pair) {
  const quote = info?.quoteMint === solMint || info?.quoteMint === "11111111111111111111111111111111"
    ? "SOL" : info?.quoteMint === wbtcMint ? "WBTC" : pair?.quoteToken?.symbol;
  const a = { official: true, mint, name: info?.name || pair?.baseToken?.name || "BitPack" };
  const symbol = info?.symbol || pair?.baseToken?.symbol;
  const subtitle = [symbol && "$" + symbol, quote && quote + " pair", "Solana mainnet"].filter(Boolean).join(" · ");
  const pool = info?.pool || (pair?.dexId === "pumpswap" ? pair.pairAddress : null);
  const isCurve = info?.complete === false;
  const stage = info?.complete === true || pool ? "Graduated" : isCurve ? "Bonding curve" : null;
  const launchRows = [
    ["Launch platform", info ? "pump.fun" : "Checking launch record…"],
    ...(stage ? [["Stage", stage]] : []),
    ...(info?.createdAt ? [["Launch date", shortDate(info.createdAt)]] : []),
    ...(info?.creator ? [["Creator", assetLink(info.creator)]] : []),
    ...(info?.curve ? [["Bonding curve", assetLink(info.curve)]] : []),
  ];
  const address = isCurve ? info.curve : pool || pair?.pairAddress;
  const venue = isCurve ? "pump.fun bonding curve" : pool ? "PumpSwap" : pair?.dexId;
  const poolRows = [
    ["Trading pair", symbol && quote ? esc(symbol + " / " + quote) : "Awaiting pair data"],
    ...(venue ? [["Venue", esc(venue)]] : []),
    ...(address ? [["Pool address", assetLink(address)]] : []),
    ...(pair?.pairCreatedAt && pair.pairAddress === address ? [["Pool opened", shortDate(pair.pairCreatedAt)]] : []),
  ];
  const sections = '<section class="panel"><h2>Launch record</h2>' + rows(launchRows) +
    '<div class="actions">' + out("https://solscan.io/token/" + mint, "View mint on Solscan") +
    (safeHTTP(info?.uri) ? out(info.uri, "Token metadata") : "") + '</div></section>' +
    '<section class="panel"><h2>Trading pool</h2>' + rows(poolRows) +
    (pair?.pairAddress ? '<div class="actions">' + out("https://dexscreener.com/solana/" + pair.pairAddress, "View pool on Dexscreener") + '</div>' : "") +
    '</section>';
  return { a, subtitle, sections };
}
function officialPage() {
  if (!officialMint) {
    const a = { name: "BitPack", official: true };
    return detailPage(a, "Awaiting the official Solana mint", tradeStrip(a, false),
      '<section class="panel"><h2>Market overview</h2><p class="note">Market data will appear once the official mint is published and trading begins.</p></section>',
      '<section class="panel"><h2>Launch record</h2>' + rows([["Planned platform", "pump.fun"], ["Network", "Solana mainnet"]]) + '</section>' +
      '<section class="panel"><h2>Trading pool</h2>' + rows([["Planned quote", "SOL"], ["Status", "Awaiting launch"]]) + '</section>');
  }
  const record = records.find((r) => r.mint === officialMint);
  if (record) return coinPage(record);
  const info = launchInfo.get(officialMint)?.value;
  const pair = cachedPair(officialMint);
  const { a, subtitle, sections } = officialDetails(officialMint, info, pair);
  return detailPage(a, subtitle, tradeStrip(a, !!info),
    '<div id="coinMedia" data-external-market>' + marketPanel(a, {}, pair) + '</div>', sections);
}
async function refreshOfficial(mint, generation) {
  const [info, pair] = await Promise.all([fetchLaunchInfo(mint), liveMarket(mint)]);
  if (generation !== token || officialMint !== mint || !$("#coinMedia[data-external-market]")) return;
  const { a, subtitle, sections } = officialDetails(mint, info, pair);
  const head = $("[data-token-header]"), trade = $("[data-token-trade]");
  if (head.querySelector("h1").textContent !== a.name || head.querySelector("p").textContent !== subtitle)
    head.innerHTML = tokenHeader(a, subtitle);
  if (info && !trade.querySelector("a.btn")) trade.innerHTML = tradeStrip(a, true);
  $(".token-detail .detail-records").innerHTML = sections;
  const fallback = info && (info.priceUsd != null || info.marketCap != null) ? {
    marketCap: info.marketCap == null ? null : Number(info.marketCap), priceUsd: info.priceUsd,
    volume: { h24: info.volume }, source: "pump.fun",
  } : null;
  $("#coinMedia").innerHTML = marketPanel(a, {}, pair || fallback);
}
function coinPage(a) {
  const demo = Boolean(a.slug);
  const p = people.find((p) => p.id === a.id);
  const media = demo
    ? marketPanel(a, a, {
        marketCap: a.marketCapUsd,
        priceUsd: a.priceUsd,
        liquidity: { usd: a.liquidityUsd },
        volume: { h24: a.volume24h },
      })
    : '<div id="coinMedia">' + marketPanel(a, {}, null) + "</div>";
  const recordControls = demo
    ? '<p class="note">This example has no mint or onchain transactions.</p>' +
      btn("#/launches?view=preview", "All preview projects")
    : '<h3>Launcher</h3><div class="code">' +
      esc(a.creator) +
      '</div><div class="actions">' +
      out("https://solscan.io/token/" + a.mint, "View mint on Solscan") +
      out("https://solscan.io/tx/" + a.signature, "Transaction receipt") +
      (safeHTTP(a.uri) ? out(safeHTTP(a.uri), "Token metadata") : "") +
      "</div>";
  const fees = demo
    ? rows([["Simulated vault credit", rewardAmount(a.previewRewardUnits)]]) +
      '<p class="note">This credit appears in the recipient’s vault preview.</p>'
    : '<h3>Distribute accrued fees</h3><p class="note">Anyone can pay the network fee to move accrued creator rewards into this contributor’s vault. Only the linked GitHub account can claim them.</p><button class="btn lineb wide" type="button" data-distribute="' +
      esc(a.signature) +
      '">Distribute to vault</button><div id="distStatus" role="status"></div>';
  return detailPage(a.mint && a.mint === officialMint ? { ...a, official: true } : a,
    "$" + a.symbol + " · WBTC · " + p.name, tradeStrip(a, !demo), media,
    '<section class="panel"><h2>Launch record</h2>' +
    rows([
      ["Quote", "WBTC"],
      ["Market", a.complete ? "Curve completed" : "Bonding curve"],
      ...(!demo && a.creatorFeeBps != null
        ? [[
            "Creator fee per trade",
            a.creatorFeeBps ? creatorFeePercent(a.creatorFeeBps) : "Pump default rate",
          ]]
        : []),
      ["Creator rewards", "100% to " + esc(p.name)],
      [demo ? "Example launch date" : "Created", shortDate(a.at * 1000)],
    ]) +
    recordControls +
    '</section><section class="panel"><h2>Reward destination</h2>' +
    personCard(p) +
    '<div class="actions">' +
    btn(vaultLink(p), "Inspect vault") +
    "</div>" +
    fees +
    "</section>"
  );
}

async function coinExtras(r, generation) {
  const [meta, pair] = await Promise.all([
    tokenMetadata(r.uri),
    liveMarket(r.mint),
  ]);
  if (token !== generation || !$("#coinMedia")) return;
  $("#coinMedia").innerHTML = marketPanel(r, meta, pair);
}
let createModule;
async function render() {
  const generation = ++token;
  const [route, id] = current();
  frame(route);
  const profileKey = id?.toLowerCase();
  const p = profileKey && people.find(
    (person) => person.login?.toLowerCase() === profileKey || person.slug === profileKey,
  );
  const pageName = {
    launches: "Launch board",
    contributors: "Contributors",
    vaults: "Reward vaults",
    create: "Create a coin",
    contributor: p?.name || "Contributor",
    vault: p ? p.name + "’s vault" : "Contributor vault",
    coin: "Launch details",
    preview: "Market preview",
    official: "Official token",
    docs: "Guide",
  };
  document.title = route === "home"
    ? "BitPack"
    : "BitPack · " + (Object.hasOwn(pageName, route) ? pageName[route] : "Page not found");
  const content = $("#content");
  const hasInitialPage = content.dataset.initialPage === route;
  let html;
  try {
    switch (route) {
      case "home":
        if (!hasInitialPage) html = home(people);
        break;
      case "launches":
        html = boardPage();
        break;
      case "create":
        createModule = await import("./create.js");
        html = createModule.page(rewardRecipients);
        break;
      case "contributors":
      case "vaults":
        html = directory(route === "vaults");
        break;
      case "vault":
      case "contributor":
        html = p
          ? await profile(p, route === "vault")
          : empty(
              "Contributor not found.",
              "Open a profile from the directory.",
            );
        break;
      case "docs":
        if (!hasInitialPage) html = guide();
        break;
      case "official":
        html = await officialPage();
        break;
      case "preview": {
        const example = previews.find((r) => r.slug === id);
        html = example
          ? coinPage(example)
          : empty(
              "Preview not found.",
              "Open one of the example projects.",
              btn("#/launches?view=preview", "Market preview"),
            );
        break;
      }
      case "coin":
        html = await coin(id);
        break;
      default:
        html = empty(
          "Page not found.",
          "Choose a page from the navigation.",
          btn("#/", "Home"),
        );
    }
  } catch (e) {
    html = empty(
      "Unable to open this page.",
      esc(e.message),
      '<button class="btn lineb" data-reload>Retry</button>',
    );
  }
  if (generation !== token) return;
  if (html !== undefined) content.innerHTML = html;
  delete content.dataset.initialPage;
  hydrateLaunchCards();
  if (route === "home") {
    updateHomeMarket();
    refreshImpact(people);
  }
  if (route === "official" && officialMint) {
    const mint = officialMint;
    const record = records.find((r) => r.mint === mint);
    if (record) coinExtras(record, generation).catch(() => {});
    else refreshOfficial(mint, generation).catch(() => {});
  }
  if (route === "coin" && detail?.signature === id)
    coinExtras(detail, generation).catch(() => {});
  if (route === "create")
    createModule.mount({
      people: rewardRecipients,
      getWallet: () => wallet,
      connect: walletDialog,
      toast,
    });
  if (route === "launches" || route === "contributors" || route === "vaults") {
    const fn = () =>
      route === "launches" ? showBoard() : renderDirectory(route === "vaults");
    for (const el of document.querySelectorAll("[data-people-group]"))
      el.onclick = () => {
        directoryGroup = el.dataset.peopleGroup;
        for (const b of document.querySelectorAll("[data-people-group]"))
          b.setAttribute("aria-pressed", String(b === el));
        const h = new URL(location.href);
        h.hash =
          "/" +
          route +
          (directoryGroup === "all" ? "" : "?group=" + directoryGroup);
        history.replaceState(null, "", h);
        fn();
      };
    $("#search").oninput = fn;
    $("#sort").onchange = fn;
    fn();
  }
}
function patch() {
  const [r] = current();
  if (r === "home") updateHomeMarket();
  if (r === "launches" && $("#results")) {
    const previewVisible = $('[data-board-view="preview"][aria-current]');
    const explicitPreview =
      new URLSearchParams(location.hash.split("?")[1]).get("view") ===
      "preview";
    if (!previewVisible || (!explicitPreview && records.length)) showBoard();
  }
  if (r === "vaults" && $("#results")) renderDirectory(true);
  if (
    r === "official" &&
    $("[data-external-market]") &&
    records.some((item) => item.mint === officialMint)
  )
    render();
  const b = $("[data-balance]");
  if (b)
    b.textContent = balanceText(people.find((p) => p.id === b.dataset.balance));
  const related = $("[data-person-board]");
  if (related) {
    const arr = records.filter((r) => r.id === related.dataset.personBoard);
    related.innerHTML = arr.length ? launchCards(arr) : personEmpty();
  }
  hydrateLaunchCards();
}
async function refresh() {
  if (refreshJob) return refreshJob;
  refreshJob = (async () => {
    const api = await protocol();
    await Promise.allSettled([
      api
        .board(people)
        .then((s) => {
          records = [
            ...new Map(
              [...s.records, ...records].map((r) => [r.mint, r]),
            ).values(),
          ];
          if (records.length <= 30) next = s.next;
          boardState = "ready";
          refreshImpact(people, s);
        })
        .catch(() => { boardState = "error"; impactBoardFailed(); })
        .finally(patch),
      api
        .balances(rewardRecipients)
        .then((s) => {
          balances = Object.fromEntries(
            Object.entries(s).map(([id, x]) => [id, api.formatWBTC(x)]),
          );
          balError = false;
        })
        .catch(() => {
          balances = null;
          balError = true;
        })
        .finally(patch),
    ]);
  })().finally(() => (refreshJob = null));
  return refreshJob;
}
document.addEventListener("click", async (e) => {
  try {
    const el = e.target.closest("a,button");
    if (!el) return;
    if (el.hasAttribute("data-copy-mint")) {
      const mint = el.dataset.copyMint;
      try {
        await navigator.clipboard.writeText(mint);
        toast("Mint address copied.");
      } catch {
        window.prompt("Copy this mint address:", mint);
      }
      return;
    }
    if (el.matches(".wallet")) walletDialog();
    if (el.hasAttribute("data-distribute")) {
      if (!wallet?.publicKey) {
        walletDialog();
        return;
      }
      el.disabled = true;
      const box = $("#distStatus");
      try {
        box.textContent =
          "Simulating distribution. Your wallet will request approval.";
        const sig = await (
          await protocol()
        ).distribute(el.dataset.distribute, people, wallet, (sig) => {
          box.innerHTML = out(
            "https://solscan.io/tx/" + sig,
            "Distribution receipt",
          );
        });
        box.innerHTML =
          "Confirmed. " + out("https://solscan.io/tx/" + sig, "Open receipt");
        refresh();
      } catch (err) {
        box.append(" " + err.message);
      } finally {
        el.disabled = false;
      }
    }
    if (el.hasAttribute("data-refresh")) await refresh();
    if (el.hasAttribute("data-reload")) await render();
    if (el.hasAttribute("data-older") && next) {
      el.disabled = true;
      const r = await (await protocol()).board(people, next);
      records = [
        ...new Map([...records, ...r.records].map((a) => [a.mint, a])).values(),
      ];
      next = r.next;
      patch();
    }
  } catch (err) {
    toast(err.message);
  }
});
function loadInitialMarketData() {
  if (current()[0] !== "docs" && boardState === "loading") {
    refresh().catch(() => {
      boardState = "error";
      balError = true;
      patch();
    });
  }
}
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  render();
  loadInitialMarketData();
});
window.addEventListener("bitpack-mint-changed", () => {
  setOfficialQuote(officialMint, officialMarket);
  const [route] = current();
  if (route === "home") {
    updateHomeMarket();
    refreshImpact(people);
  }
  if (route === "official" || route === "coin") render();
  if (route === "launches" && $("#results")) showBoard();
});
setInterval(() => {
  if (document.hidden || !officialMint || !needsQuote(officialMint)) return;
  if (document.querySelector(".official-card [data-quote-mint]")) hydrateLaunchCards();
  if (current()[0] === "official" && $("#coinMedia")) {
    const record = records.find((r) => r.mint === officialMint);
    if (record) coinExtras(record, token).catch(() => {});
    else refreshOfficial(officialMint, token).catch(() => {});
  }
}, 5000);
window.addEventListener("bitpack-launched", () => refresh());
await render();
loadInitialMarketData();
setInterval(() => {
  if (document.visibilityState === "visible" && current()[0] !== "docs")
    refresh().catch(() => {});
}, 60000);
