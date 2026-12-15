import people from "../public/people.json";
import snapshot from "./launch-snapshot.json";
import { creatorFeePercent, formatWBTC } from "./amounts.js";
import { royaltyPanel, weeklyPanel, weeklyLabel, weeklyOrder, directionWeeklyLabel, weeklyAsOf, refreshRewardIndex } from "./reward-index-view.js";
import { guide } from "./guide.js";
import { home } from "./home.js";
import { collectLaunches, refreshImpact, impactBoardFailed, projectEarnedText } from "./impact-panel.js";
import { mountWalletPicker } from "./wallet-picker.js";
import { payoutPanel, mountPayout } from "./reward-delivery-ui.js";
import "./home-carousel.js";
import "./price-chart.js";
import {
  launchCard,
  liveMarket,
  cachedPair,
  setOfficialQuote,
  byMarketCap,
  officialCard,
  needsQuote,
  marketChanged,
  marketPanel,
  hydrateLaunchCards,
  tokenMark,
  tokenMetadata,
} from "./market.js";
import { official as trackedToken } from "./official-token.js";
import { mountProjectBar, officialMint, officialMarket, mintPublished, projectConfigReady } from "./project-bar.js";
import { cachedLaunchInfo, fetchLaunchInfo, needsLaunchInfo } from "./pump-market.js";
import { quoteSymbol, curveStage } from "./market-pair.js";
import { groups, contributorCards, personCard, profileHeader, roleText, workPanel, identityPanel, vaultDirectoryRow, claimMark } from "./directory.js";
import {
  esc,
  out,
  btn,
  heading,
  vaultLink,
  rows,
  empty,
  short,
  shortDate,
  copyAddress,
  safeHTTP,
} from "./ui.js";
const $ = (s) => document.querySelector(s),
  base = "#/",
  protocol = () => import("./protocol.js");
mountProjectBar($("#project-bar"), toast);
// Pump derives each reward vault from the account's stable numeric GitHub ID.
const rewardRecipients = people.filter((person) => person.id);
const directoryAddresses = new Map();
let claimHistory = snapshot.vaultClaims ?? {}, claimJob;
async function refreshClaims() {
  if (!["vaults", "vault", "contributor"].includes(current()[0])) return;
  if (claimJob) return claimJob;
  claimJob = import("./vault-claims.js").then(api => api.vaultClaimHistory(rewardRecipients, claimHistory))
    .then(history => {
      claimHistory = history;
      if (current()[0] === "vaults" && $("#results")) renderDirectory(true);
      const status = $("[data-claim-status]");
      if (status) status.innerHTML = claimMark(history[status.dataset.claimStatus], true);
    }).catch(() => {}).finally(() => { claimJob = null; });
  return claimJob;
}
let records = snapshot.records,
  boardState = "loading",
  balances = snapshot.vaultRewards ?? null,
  balanceReadAt = balances ? (snapshot.vaultRewardsAsOf ?? snapshot.asOf) : null,
  balError = false,
  wallet = null,
  token = 0,
  refreshJob,
  detail = null;

function frame(route) {
  const active = {
    contributor: "contributors", vault: "vaults", coin: "launches",
    official: "official",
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
  const candidates = records.filter(
    (r) => !officialMint || r.mint !== officialMint,
  );
  const selection = [...candidates].sort(byMarketCap).slice(0, 9);
  carousel.setCards(pinnedCard() + selection.map(cardFor).join(""));
  if (refreshSort) {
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
const clearSearch = '<button type="button" class="btn lineb" data-clear-search>Clear search</button>';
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
        ? "Unclaimed WBTC includes funds in the vault and creator fees awaiting distribution from paired BitPack projects. A green check marks a confirmed WBTC claim."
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
    (v ? "" : '<div data-direction-summary></div>') +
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
        [p.name, p.login && "@" + p.login, roleText(p, directoryGroup), ...p.groups.map((k) => groups[k])]
          .join(" ")
          .toLowerCase()
          .includes(q),
    );
  if ($("#sort")?.value === "name")
    a.sort((a, b) => a.name.localeCompare(b.name));
  const summary = $("[data-direction-summary]");
  if (summary) {
    const tracked = ["solana", "ethereum"].includes(directoryGroup);
    summary.hidden = !tracked;
    summary.innerHTML = tracked ? '<section class="panel direction-summary"><div><b>' +
      esc(directionWeeklyLabel(directoryGroup)) + '</b><p>Delivered to vaults from launches in this direction over the last 7 days.</p><small>Index as of ' +
      esc(weeklyAsOf()) + '</small></div>' + btn("#/create?group=" + directoryGroup, "Launch for this research") + '</section>' : "";
  }
  $("#results").innerHTML = a.length
    ? v
      ? a
          .map((p) => {
            const address = directoryAddresses.get(p.id);
            return vaultDirectoryRow(p, vaultLink(p, directoryGroup), balanceText(address), address, claimHistory[p.id], balances && Object.hasOwn(balances, address) ? balanceReadAt : null);
          })
          .join("")
      : contributorCards(a, directoryGroup)
    : empty("No matches.", "Try another name or GitHub handle.", q ? clearSearch : "");
}
function balanceText(address, part = "total") {
  const reward = balances?.[address];
  if (!reward) return balError ? "Rewards unavailable" : "Checking…";
  const units = part === "total" ? BigInt(reward.held) + BigInt(reward.pending) : reward[part];
  return formatWBTC(units) + " WBTC";
}
function boardPage() {
  return (
    heading(
      "Launch board",
      "Explore launches.",
      "Inspect a coin’s mint, WBTC market, contributor and permanent creator-fee allocation.",
    ) +
    inputSearch("Search coin, ticker, mint or contributor", [
      ["cap-desc", "Market cap: high to low"],
      ["cap-asc", "Market cap: low to high"],
      ["wbtc-7d", "WBTC delivered: last 7 days"],
      ["new", "Newest first"],
      ["old", "Oldest first"],
      ["name", "Name A–Z"],
    ]) +
    '<div class="board-tools"><span id="board-count" aria-live="polite"></span>' +
    '<button type="button" class="btn lineb" data-refresh-board>Refresh launches</button></div>' +
    '<div id="results" class="launch-results">' + launchCards([]) +
    '<div class="board-feedback" hidden></div>' +
    '<nav class="board-pagination" aria-label="Launch board pages" hidden>' +
    '<button type="button" class="btn lineb" data-page-step="-1">Previous</button>' +
    '<span class="page-count" aria-live="polite" aria-atomic="true"></span>' +
    '<button type="button" class="btn lineb" data-page-step="1">Next</button></nav></div>'
  );
}
let boardRevision = 0;
let boardIndex = 0, pageCapacity = 0;
function capacityFor(grid) {
  return 5 * getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
}
const boardResize = new ResizeObserver(() => {
  const grid = $(".launch-results .launch-grid");
  if (grid && capacityFor(grid) !== pageCapacity) showBoard();
});
function showBoard(refreshSort = true) {
  const grid = $(".launch-results .launch-grid");
  if (!grid) return;
  const revision = ++boardRevision;
  const order = $("#sort").value;
  const q = ($("#search")?.value || "").trim().toLowerCase();
  const source = records.filter(
    (r) => !officialMint || r.mint !== officialMint,
  );
  const sorted = source
    .filter((r) => {
      const p = people.find((p) => p.id === r.id);
      return [r.name, "$" + r.symbol, r.mint, p?.name, p?.login && "@" + p.login]
        .join(" ")
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => {
      if (order === "name") return a.name.localeCompare(b.name);
      if (order === "old") return a.at - b.at;
      if (order === "wbtc-7d") return weeklyOrder(a,b);
      if (order === "cap-desc" || order === "cap-asc")
        return byMarketCap(a, b, order === "cap-asc");
      return b.at - a.at || a.name.localeCompare(b.name);
    });
  const capacity = capacityFor(grid);
  const officialRecord = officialMint && records.find(r => r.mint === officialMint);
  const officialPerson = officialRecord && people.find(p => p.id === officialRecord.id);
  const officialSymbol = officialRecord?.symbol || cachedPair(officialMint)?.baseToken?.symbol || "BITPACK";
  const pin = !q || ["BitPack", "$" + officialSymbol, officialMint, officialRecord?.name,
    officialPerson?.name, officialPerson?.login && "@" + officialPerson.login]
    .some(value => value && value.toLowerCase().includes(q));
  const pinnedCount = Number(pin);
  const total = sorted.length + pinnedCount;
  const pageCount = Math.max(1, Math.ceil(total / capacity));
  boardIndex = Math.min(Math.floor(boardIndex * pageCapacity / capacity), pageCount - 1);
  pageCapacity = capacity;
  const start = boardIndex * capacity;
  const visible = sorted.slice(Math.max(0, start - pinnedCount), start + capacity - pinnedCount);
  grid.innerHTML = (pin && start === 0 ? pinnedCard() : "") + visible.map(r => order === "wbtc-7d" ? launchCard(r,people.find(p=>p.id===r.id),"",weeklyLabel(r.mint)) : cardFor(r)).join("");
  const counter = $("#board-count");
  const resultLabel = total + (q ? (total === 1 ? " match" : " matches") : (total === 1 ? " project" : " projects"));
  const period = order === "wbtc-7d" ? " · 7 days through " + weeklyAsOf() : "";
  const countText = resultLabel + period + (boardState === "error" ? " · Live update unavailable" : "");
  if (counter.textContent !== countText) counter.textContent = countText;

  const feedback = $(".board-feedback");
  feedback.hidden = q ? total > 0 : sorted.length > 0;
  if (!feedback.hidden)
    feedback.innerHTML = q ? empty("No matching launches.", "Try another name, ticker, mint or contributor.", clearSearch) : blankBoard();
  const nav = $(".board-pagination");
  nav.hidden = pageCount < 2;
  nav.querySelector('[data-page-step="-1"]').disabled = boardIndex === 0;
  nav.querySelector('[data-page-step="1"]').disabled = boardIndex + 1 === pageCount;
  const count = nav.querySelector(".page-count");
  const label = "Page " + (boardIndex + 1) + " of " + pageCount;
  if (count.textContent !== label) count.textContent = label;
  if (refreshSort && order.startsWith("cap-")) {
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
function contributionRows(projects, requestedPage = 1) {
  const official = projectConfigReady ? officialMint : snapshot.officialMint;
  const community = projects.filter(project => project.mint !== official)
    .sort((a, b) => b.slot - a.slot || a.mint.localeCompare(b.mint));
  if (!community.length) return personEmpty();
  const pages = Math.ceil(community.length / 10);
  const page = Math.max(1, Math.min(requestedPage, pages));
  const start = (page - 1) * 10;
  const navButton = (label, target) => '<button type="button" class="btn lineb" data-contribution-page="' +
    target + '"' + (target < 1 || target > pages ? " disabled" : "") + '>' + label + '</button>';
  const nav = pages > 1 ? '<nav class="board-pagination" aria-label="Confirmed launch pages">' +
    navButton("Previous", page - 1) + '<span tabindex="-1" aria-live="polite">Page ' + page + ' of ' + pages +
    '</span>' + navButton("Next", page + 1) + '</nav>' : '';
  return '<ul class="contribution-rows" data-page="' + page + '">' + community.slice(start, start + 10).map(project =>
    '<li><a href="#/coin/' + esc(project.signature) + '">' + tokenMark(project) + '<span class="contribution-name"><b>' +
    esc(project.name) + '</b><small>$' + esc(project.symbol) + '</small></span><strong data-project-earned="' +
    esc(project.mint) + '">' + esc(projectEarnedText(project.mint)) + '</strong></a></li>'
  ).join("") + '</ul>' + nav;
}
function feeSourceList(ata) {
  const sources = balances?.[ata]?.sources;
  if (!sources?.length) return "";
  return '<h3>Where pending WBTC is held</h3><ul class="fee-sources">' + sources.map(source =>
    '<li><b>' + esc(source.name) + '</b> · ' + esc(formatWBTC(source.amount)) + ' WBTC' +
    '<small>' + esc(source.label) + '</small><a class="code address" href="https://solscan.io/account/' +
    esc(source.address) + '" target="_blank" rel="noopener noreferrer">' + esc(source.address) + '</a></li>'
  ).join("") + '</ul>';
}
async function profile(p, isVault) {
  const group = new URLSearchParams(location.hash.split("?")[1]).get("group");
  const profileHero = profileHeader(p, isVault, group);
  if (!p.id)
    return (
      profileHero + '<div class="workspace">' +
      workPanel(p, group) + '<div>' + identityPanel(p) +
      '<article class="panel"><h2>Reward vault</h2><p>Reward pairing becomes available when a GitHub account is listed for this contributor.</p></article></div></div>'
    );
  const api = await protocol();
  const address = api.vault(p.id).toBase58(),
    ata = api.quoteAccount(p.id).toBase58();
  const projects = records.filter((r) => r.id === p.id);
  const amount = part => '<span data-balance="' + ata + '" data-part="' + part + '">' + balanceText(ata, part) + '</span>';
  const work = workPanel(p, group);
  const vaultPanel =
    '<div class="panel"><h2>WBTC reward vault</h2>' +
    rows([
      ["Unclaimed WBTC", amount("total")],
      ["In WBTC vault", amount("held")],
      ["Awaiting distribution", amount("pending")],
      ["Settlement", "Solana mainnet"],
      ["Identity", "GitHub #" + p.id],
      ["Creator allocation", "100% per paired coin"],
      ["WBTC claim history", '<span data-claim-status="' + esc(p.id) + '">' + claimMark(claimHistory[p.id], true) + '</span>'],
    ]) +
    '<p class="note">BitPack monitors paired projects and submits outstanding WBTC fees for distribution. Once WBTC reaches this vault, the contributor can claim it through Pump Rewards using their linked GitHub account. This vault can also receive WBTC from other Pump projects.</p>' +
    (isVault ? '<div data-fee-sources="' + ata + '">' + feeSourceList(ata) + '</div>' : '') + '</div>';
  const pubkeys =
    '<div class="panel"><h2>Onchain addresses</h2>' +
    [
      ["WBTC vault address", ata],
      ["Solana rewards account (Pump)", address],
      ["WBTC quote mint", api.WBTC.toBase58()],
    ]
      .map(
        ([l, k]) =>
          "<h3>" +
          l +
          '</h3><p class="code address">' +
          esc(k) +
          " " + copyAddress(k, l) + "</p>" +
          out("https://solscan.io/account/" + k, "Inspect account"),
      )
      .join("") +
    '<p class="note">The WBTC vault address receives distributed rewards. Its balance is shown under “In WBTC vault”. Pump derives the Solana rewards account from this contributor’s GitHub identity.</p></div>';
  const claim = isVault ? payoutPanel(p) : "";
  return (
    profileHero +
    '<div class="workspace"><div>' +
    (isVault ? vaultPanel + ledgerPanel("rewards", p.id) : work) +
    '<section class="panel"><h2>Confirmed launches</h2><p class="note">Lifetime WBTC creator fees earned by each paired project, including fees awaiting distribution.</p><div data-person-board="' +
    esc(p.id) + '">' + contributionRows(projects) + '</div></section>' +
    '</div><div>' +
    (isVault ? claim + pubkeys : vaultPanel + identityPanel(p)) +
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
  return (
    '<header class="intro token-intro"><span class="kicker">' +
    (a.official ? "Official token" : "Confirmed BitPack launch") +
    '</span><div class="coin-title">' + tokenMark(a, a.official) + '<div><h1>' +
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
      : "<span>TBA</span>") +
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
  const chart = a.mint ? '<price-chart class="panel" data-mint="' + esc(a.mint) +
    '"></price-chart>' :
    '<section class="panel"><h2>Price chart</h2><p class="chart-empty">Price history will appear with the first confirmed trades.</p></section>';
  return '<div class="detail-market">' + chart + media + '</div>';
}
function ledgerPanel(kind, person = "", mint = "") {
  return '<receipt-ledger class="panel ledger-panel" data-ledger="' + esc(kind) + '" data-person="' +
    esc(person) + '" data-mint="' + esc(mint) + '"><p class="note">Loading receipts…</p></receipt-ledger>';
}
function mountLedger() {
  const el = $("receipt-ledger");
  if (!el) return;
  import("./receipt-ledger.js").then(() => {
    if (el.isConnected) el.setProjects(detail ? [...records, detail] : records);
  }).catch(() => { if (el.isConnected) el.textContent = "Receipt history is temporarily unavailable."; });
}
function detailPage(a, subtitle, trade, media, sections) {
  return '<article class="token-detail"><div class="detail-head"><div data-token-header>' +
    tokenHeader(a, subtitle) + '</div><div data-token-trade>' + trade + "</div></div>" +
    (a.official && a.mint === trackedToken.mint ? ledgerPanel("burn") + royaltyPanel() : "") +
    chartAndMarket(a, media) + '<div class="detail-records">' + sections + "</div></article>";
}

function assetLink(address, token = false) {
  return out("https://solscan.io/" + (token ? "token/" : "account/") + address, short(address));
}
function officialDetails(mint, info, pair) {
  const quote = quoteSymbol(info, pair);
  const a = { official: true, mint, name: info?.name || pair?.baseToken?.name || "BitPack" };
  const symbol = info?.symbol || pair?.baseToken?.symbol;
  const subtitle = [symbol && "$" + symbol, quote && quote + " pair", "Solana mainnet"].filter(Boolean).join(" · ");
  const pool = info?.pool || (pair?.dexId === "pumpswap" ? pair.pairAddress : null);
  const isCurve = info?.complete === false;
  const stage = curveStage(info?.complete);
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
  const info = cachedLaunchInfo(officialMint);
  const pair = cachedPair(officialMint);
  const { a, subtitle, sections } = officialDetails(officialMint, info, pair);
  return detailPage(a, subtitle, tradeStrip(a, !!info),
    '<div id="coinMedia" data-external-market>' + marketPanel({}, pair) + '</div>', sections);
}
async function refreshOfficial(mint, generation) {
  const [info, pair] = await Promise.all([fetchLaunchInfo(mint), liveMarket(mint)]);
  const meta = info?.uri ? await tokenMetadata(info.uri) : {};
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
  $("#coinMedia").innerHTML = marketPanel(meta, pair || fallback);
}
function coinPage(a) {
  const p = people.find((p) => p.id === a.id);
  const media = '<div id="coinMedia">' + marketPanel({}, null) + "</div>";
  const recordControls = '<h3>Launcher</h3><div class="code">' +
      esc(a.creator) +
      '</div><div class="actions">' +
      out("https://solscan.io/token/" + a.mint, "View mint on Solscan") +
      out("https://solscan.io/tx/" + a.signature, "Transaction receipt") +
      (safeHTTP(a.uri) ? out(safeHTTP(a.uri), "Token metadata") : "") +
      "</div>";
  const fees = '<h3>Distribute accrued fees</h3><p class="note">Anyone can pay the network fee to move accrued creator rewards into this contributor’s vault. Only the linked GitHub account can claim them.</p><button class="btn lineb wide" type="button" data-distribute="' +
      esc(a.signature) +
      '">Distribute to vault</button><div id="distStatus" role="status"></div>';
  return detailPage(a.mint && a.mint === officialMint ? { ...a, official: true } : a,
    "$" + a.symbol + " · WBTC · " + p.name, tradeStrip(a, true), media,
    '<section class="panel"><h2>Launch record</h2>' +
    rows([
      ["Quote", "WBTC"],
      ["Market", a.complete ? "Curve completed" : "Bonding curve"],
      ...(a.creatorFeeBps != null
        ? [[
            "Creator fee per trade",
            a.creatorFeeBps ? creatorFeePercent(a.creatorFeeBps) : "Pump default rate",
          ]]
        : []),
      ["Creator rewards", "100% to " + esc(p.name)],
      ["Created", shortDate(a.at * 1000)],
    ]) +
    recordControls +
    '<div class="allocation-check" data-allocation><h3>Launch allocation check</h3><p class="note">Reading the finalized launch and fee configuration…</p></div>' +
    '</section><section class="panel"><h2>Reward destination</h2>' +
    personCard(p) +
    '<div class="actions">' +
    btn(vaultLink(p), "Inspect vault") +
    "</div>" +
    fees +
    "</section>"
  ) + (a.mint === officialMint ? "" : (new URLSearchParams(location.hash.split("?")[1]).get("view")==="weekly" ? weeklyPanel(a.mint) : "") + ledgerPanel("rewards", a.id, a.mint));
}

async function checkLaunchAllocation(record, generation) {
  const target = $("[data-allocation]");
  if (!target) return;
  let body;
  try {
    const checked = await (await protocol()).loadRecord(record.signature, people, "finalized");
    if (!checked || checked.mint!==record.mint || checked.id!==record.id) throw Error();
    const a=checked.allocation, person=people.find(p=>p.id===checked.id);
    body = '<p class="note">Verified on Solana · '+out("https://solscan.io/block/"+a.slot,"Block "+a.slot)+'</p>' +
      rows([["Trading pair",out("https://solscan.io/token/"+a.quote,checked.symbol+" / WBTC")],
        ...(checked.direction ? [["Support direction",btn("#/contributors?group="+checked.direction,groups[checked.direction])]] : []),
        ["Recipient",btn(vaultLink(person,checked.direction),person.name)],["WBTC vault",assetLink(a.tokenAccount)+" "+copyAddress(a.tokenAccount,person.name+" WBTC vault")],
        ["Creator fee allocation",(a.shareBps/100)+"% · Locked"]])+
      '<div class="actions">'+out("https://solscan.io/account/"+a.config,"Fee configuration")+out("https://solscan.io/tx/"+record.signature,"Launch receipt")+'</div>';
  } catch {
    body='<p class="note">The finalized allocation could not be verified yet.</p><button class="btn lineb" type="button" data-recheck-allocation>Check again</button>';
  }
  if(generation!==token || !target.isConnected) return;
  target.innerHTML="<h3>Launch allocation check</h3>"+body;
  const retry=target.querySelector("button");
  if(retry) retry.onclick=()=>{retry.disabled=true;checkLaunchAllocation(record,generation);};
}
async function coinExtras(r, generation) {
  const [meta, pair] = await Promise.all([
    tokenMetadata(r.uri),
    liveMarket(r.mint),
  ]);
  if (token !== generation || !$("#coinMedia")) return;
  $("#coinMedia").innerHTML = marketPanel(meta, pair);
}
let createModule;
let payoutSession;
async function render() {
  payoutSession?.abort();
  if (current()[0] === "preview" || location.hash === "#/launches?view=preview")
    history.replaceState(history.state, "", "#/launches");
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
        if (route === "vaults" && !directoryAddresses.size) {
          const api = await protocol();
          for (const person of rewardRecipients) directoryAddresses.set(person.id, api.quoteAccount(person.id).toBase58());
        }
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
  boardResize.disconnect();
  if (route === "launches") {
    boardIndex = 0;
    pageCapacity = 0;
    const grid = $(".launch-results .launch-grid");
    grid.tabIndex = -1;
    boardResize.observe(grid);
  }
  delete content.dataset.initialPage;
  mountLedger();
  if (route === "vault" && p?.id && content.querySelector(".payout")) {
    payoutSession = new AbortController();
    mountPayout(content.querySelector(".payout"), p, () => wallet, walletDialog, payoutSession.signal);
  }
  hydrateLaunchCards();
  if (route === "home") updateHomeMarket();
  if (route === "official" && officialMint) {
    const mint = officialMint;
    const record = records.find((r) => r.mint === mint);
    if (record) coinExtras(record, generation).catch(() => {});
    else refreshOfficial(mint, generation).catch(() => {});
  }
  if (route === "coin" && detail?.signature === id) {
    coinExtras(detail,generation).catch(()=>{});
    checkLaunchAllocation(detail,generation);
    const view=new URLSearchParams(location.hash.split("?")[1]).get("view");
    if(view==="allocation" || view==="weekly") {
      const node=$(view==="weekly"?"[data-weekly-project]":"[data-allocation]");
      if(node) requestAnimationFrame(()=>{if(node.isConnected) node.scrollIntoView({block:"start"});});
    }
  }
  if (route==="official" || route==="launches" || route==="coin" || route==="contributors") refreshRewardIndex();
  if (route === "create")
    createModule.mount({
      people: rewardRecipients,
      getWallet: () => wallet,
      connect: walletDialog,
      toast,
    });
  if (route === "launches" || route === "contributors" || route === "vaults") {
    const params = new URLSearchParams(location.hash.split("?")[1]);
    const search = $("#search"), sort = $("#sort");
    search.value = params.get("q") || "";
    const selectedSort = params.get("sort");
    if (Array.from(sort.options).some(option => option.value === selectedSort)) sort.value = selectedSort;
    const fn = () => {
      if (route === "launches") {
        boardIndex = 0;
        showBoard();
      } else renderDirectory(route === "vaults");
    };
    const changeFilters = () => {
      const query = new URLSearchParams();
      if (route !== "launches" && directoryGroup !== "all") query.set("group", directoryGroup);
      if (search.value.trim()) query.set("q", search.value.trim());
      if (sort.selectedIndex > 0) query.set("sort", sort.value);
      history.replaceState(history.state, "", "#/" + route + (query.size ? "?" + query : ""));
      fn();
    };
    for (const el of document.querySelectorAll("[data-people-group]"))
      el.onclick = () => {
        directoryGroup = el.dataset.peopleGroup;
        for (const b of document.querySelectorAll("[data-people-group]"))
          b.setAttribute("aria-pressed", String(b === el));
        changeFilters();
      };
    search.oninput = changeFilters;
    sort.onchange = changeFilters;
    fn();
  }
  if (document.querySelector('[data-impact="launches"], [data-person-board]')) refreshImpact(people);
  refreshClaims();
}
function patch() {
  const [r] = current();
  mountLedger();
  if (r === "home") updateHomeMarket();
  if (r === "launches" && $("#results")) showBoard();
  if (r === "vaults" && directoryAddresses.size && $("#results")) renderDirectory(true);
  if (
    r === "official" &&
    $("[data-external-market]") &&
    records.some((item) => item.mint === officialMint)
  )
    render();
  for (const b of document.querySelectorAll("[data-balance]"))
    b.textContent = balanceText(b.dataset.balance, b.dataset.part);
  const sources = $("[data-fee-sources]");
  if (sources) {
    const markup = feeSourceList(sources.dataset.feeSources);
    if (sources.innerHTML !== markup) sources.innerHTML = markup;
  }
  const related = $("[data-person-board]");
  if (related) {
    const arr = records.filter((r) => r.id === related.dataset.personBoard);
    related.innerHTML = contributionRows(arr, Number(related.querySelector("[data-page]")?.dataset.page ?? 1));
  }
  hydrateLaunchCards();
}
async function refresh() {
  if (refreshJob) return refreshJob;
  refreshJob = (async () => {
    const api = await protocol();
    await api.board(people)
        .then(async (s) => {
          const updated = await collectLaunches(people, s);
          const mints = new Set(updated.map(r => r.mint));
          if (records.some(r => !mints.has(r.mint))) throw Error("Incomplete launch history");
          records = updated;
          boardState = "ready";
          refreshImpact(people, { records, next: null });
        })
        .catch(() => { boardState = "error"; impactBoardFailed(); })
        .finally(patch);
    await refreshVaultRewards();
  })().finally(() => (refreshJob = null));
  return refreshJob;
}
let vaultRead;
function refreshVaultRewards() {
  if (vaultRead) return vaultRead;
  const source = records, mint = projectConfigReady ? officialMint : snapshot.officialMint;
  vaultRead = import("./vault-rewards.js").then(api => api.readVaultRewards(rewardRecipients, source, mint))
    .then(result => {
      if (records !== source || mint !== (projectConfigReady ? officialMint : snapshot.officialMint)) return;
      balances = result;
      balanceReadAt = new Date().toISOString();
      balError = false;
    }).catch(() => { balError = true; }).finally(() => { vaultRead = null; patch(); });
  return vaultRead;
}
document.addEventListener("click", async (e) => {
  try {
    const el = e.target.closest("a,button");
    if (!el) return;
    if (el.matches("[data-contribution-page]:enabled")) {
      const related = el.closest("[data-person-board]");
      related.innerHTML = contributionRows(records.filter(r => r.id === related.dataset.personBoard), Number(el.dataset.contributionPage));
      hydrateLaunchCards();
      related.querySelector('[aria-live="polite"]')?.focus({ preventScroll: true });
      return;
    }
    if (el.hasAttribute("data-copy-mint") || el.hasAttribute("data-copy-address")) {
      const address = el.dataset.copyAddress || el.dataset.copyMint;
      try {
        await navigator.clipboard.writeText(address);
        toast(el.dataset.copyMint ? "Mint address copied." : "Address copied.");
      } catch {
        window.prompt(el.getAttribute("aria-label"), address);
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
        if (box.isConnected) $("receipt-ledger")?.refresh?.(false);
        refresh();
      } catch (err) {
        box.append(" " + err.message);
      } finally {
        el.disabled = false;
      }
    }
    if (el.hasAttribute("data-clear-search")) {
      const search = $("#search");
      search.value = "";
      search.dispatchEvent(new Event("input"));
      search.focus();
    }
    if (el.hasAttribute("data-refresh-board")) {
      el.disabled = true;
      el.textContent = "Refreshing…";
      try {
        await refresh();
        toast(boardState === "ready" ? "Launch board updated." : "Live launch records are temporarily unavailable.");
      } finally {
        el.disabled = false;
        el.textContent = "Refresh launches";
      }
    }
    if (el.hasAttribute("data-refresh")) await refresh();
    if (el.hasAttribute("data-reload")) await render();
    if (el.matches(".board-pagination [data-page-step]:enabled")) {
      boardIndex += Number(el.dataset.pageStep);
      showBoard();
      const grid = $(".launch-results .launch-grid");
      grid.focus({ preventScroll: true });
      grid.scrollIntoView({ block: "start", behavior: "instant" });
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
  if (route === "home") updateHomeMarket();
  refreshImpact(people);
  if (route === "official" || route === "coin") render();
  if (route === "vault" || route === "contributor") patch();
  if (route === "launches" && $("#results")) showBoard();
});
const changedMints = new Set();
let watchTimer;
function marketNotification(mint) {
  changedMints.add(mint);
  if (watchTimer) return;
  watchTimer = setTimeout(() => {
    watchTimer = null;
    for (const changed of changedMints) marketChanged(changed);
    changedMints.clear();
    if (document.hidden) return;
    hydrateLaunchCards();
    refreshImpact(people);
    if (current()[0] === "coin" && detail) coinExtras(detail, token).catch(() => {});
  }, 1000);
}
function syncMarketWatches() {
  const route = current()[0];
  const mints = new Map();
  if (!document.hidden && ["home", "launches", "coin", "vaults", "vault", "contributor"].includes(route)) {
    const visible = new Set(Array.from(document.querySelectorAll("[data-quote-mint]"), el => el.dataset.quoteMint));
    const recipients = new Set(Array.from(document.querySelectorAll("[data-person-board]"), el => el.dataset.personBoard));
    for (const r of records) {
      if (visible.has(r.mint) || recipients.has(String(r.id)) || (route === "coin" && r.mint === detail?.mint))
        mints.set(r.mint, Boolean(r.complete));
    }
  }
  protocol().then(api => api.watchMarketAccounts(mints, marketNotification)).catch(() => {});
}
document.addEventListener("visibilitychange", syncMarketWatches);
setInterval(() => {
  syncMarketWatches();
  if (document.hidden) return;
  const visibleQuotes = document.querySelectorAll("[data-quote-mint]");
  if (Array.from(visibleQuotes).some(el => needsQuote(el.dataset.quoteMint))) hydrateLaunchCards();
  if (current()[0] === "coin" && detail?.mint && needsQuote(detail.mint)) coinExtras(detail, token).catch(() => {});
  if (!officialMint) return;
  const refreshQuote = needsQuote(officialMint);
  if (!refreshQuote && needsLaunchInfo(officialMint) && document.querySelector(".official-card [data-quote-mint]"))
    hydrateLaunchCards();
  if (refreshQuote && current()[0] === "official" && $("#coinMedia")) {
    const record = records.find((r) => r.mint === officialMint);
    if (record) coinExtras(record, token).catch(() => {});
    else refreshOfficial(officialMint, token).catch(() => {});
  }
}, 5000);
setInterval(() => {
  if (!document.hidden) refreshImpact(people);
  if (!document.hidden && ["vaults", "vault", "contributor"].includes(current()[0])) refreshVaultRewards();
}, 15000);
window.addEventListener("bitpack-reward-index",()=>{
  const royalty=$("[data-royalties]"), weekly=$("[data-weekly-project]");
  if(current()[0]==="contributors" && $("#results")) renderDirectory(false);
  if(royalty) royalty.outerHTML=royaltyPanel();
  if(weekly) weekly.outerHTML=weeklyPanel(weekly.dataset.weeklyProject);
  if(current()[0]==="launches" && $("#sort")?.value==="wbtc-7d") showBoard(false);
});
setInterval(()=>{if(!document.hidden && ["official","launches","coin","contributors"].includes(current()[0])) refreshRewardIndex();},60000);
window.addEventListener("bitpack-launched", () => refresh());
await render();
loadInitialMarketData();
setInterval(() => {
  if (document.visibilityState === "visible" && current()[0] !== "docs")
    refresh().catch(() => {});
  if (!document.hidden) refreshClaims();
}, 60000);
