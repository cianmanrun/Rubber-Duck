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
  byMarketCap,
  officialCard,
  previewArt,
  needsQuote,
  marketPanel,
  hydrateLaunchCards,
  tokenMetadata,
} from "./market.js";
import { mountProjectBar, officialMint } from "./project-bar.js";
import { groups, roleText, workPanel, identityPanel } from "./directory.js";
import {
  esc,
  icon,
  personSocials,
  out,
  btn,
  heading,
  section,
  more,
  personLink,
  vaultLink,
  avatar,
  card,
  rows,
  empty,
  short,
  shortDate,
  logo,
  safeHTTP,
} from "./ui.js";
const $ = (s) => document.querySelector(s),
  base = "#/",
  protocol = () => import("./protocol.js");
mountProjectBar($("#project-bar"), toast);
const people = await fetch("./people.json", { cache: "no-cache" }).then((r) => {
  if (!r.ok) throw Error("Directory unavailable");
  return r.json();
});
let records = [],
  next = null,
  boardState = "loading",
  balances = null,
  balError = false,
  wallet = null,
  token = 0,
  refreshJob,
  detail = null;

const list = [
  ["home", "Overview"],
  ["launches", "Launch board"],
  ["create", "Create a coin"],
  ["contributors", "Contributors", "people"],
  ["vaults", "Reward vaults"],
  ["docs", "Guide", "docs"],
];
const walletText = () =>
  wallet?.publicKey ? short(wallet.publicKey.toString()) : "Connect wallet";
const walletBtn = () =>
  '<button class="btn duckb wallet">' +
  icon("wallet") +
  esc(walletText()) +
  "</button>";
function frame(route) {
  const active =
    {
      contributor: "contributors",
      vault: "vaults",
      coin: "launches",
      preview: "launches",
      official: "launches",
    }[route] || route;
  const nav = ([k, label, i], mobile = false) =>
    "<a " +
    (active === k ? 'aria-current="page" class="on"' : "") +
    ' href="#/' +
    (k === "home" ? "" : k) +
    '">' +
    icon(i || k) +
    (mobile
      ? {
          home: "Home",
          launches: "Board",
          create: "Create",
          contributors: "People",
          vaults: "Vaults",
          docs: "Guide",
        }[k]
      : label) +
    "</a>";
  $("#sidebar").innerHTML =
    '<a class="logo" href="#/">' +
    logo +
    '</a><div class="navgroup">Launchpad</div><nav>' +
    list
      .slice(0, 3)
      .map((x) => nav(x))
      .join("") +
    '</nav><div class="navgroup">Directory</div><nav>' +
    list
      .slice(3)
      .map((x) => nav(x))
      .join("") +
    '</nav><div class="foot">' +
    walletBtn() +
    '<a class="xl" href="#/docs">' +
    icon("btc") +
    "WBTC on Solana</a></div>";
  $("#mobile").innerHTML =
    '<a class="logo" href="#/" aria-label="SatPack home"><img class="mark" src="./mark.svg" alt=""><b>SatPack</b></a>' +
    walletBtn();
  $("#tabs").innerHTML = list.map((x) => nav(x, true)).join("");
}
export function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("#toast").classList.remove("on"), 4000);
}
function providers() {
  return [
    [
      "Phantom",
      window.phantom?.solana || (window.solana?.isPhantom && window.solana),
      "https://phantom.com/download",
    ],
    ["Solflare", window.solflare, "https://solflare.com/download"],
  ];
}
function walletDialog() {
  const d = $("#walletDialog");
  $("#walletBody").innerHTML = wallet?.publicKey
    ? '<h2>Connected wallet</h2><p class="walletid">' +
      esc(wallet.publicKey.toString()) +
      '</p><button class="btn lineb" data-disconnect>Disconnect</button>'
    : "<h2>Connect a wallet</h2><p>Use a Solana wallet to review and sign your launch.</p>" +
      providers()
        .map(([n, p, href], i) =>
          p
            ? '<button class="btn lineb" data-provider="' +
              i +
              '">' +
              n +
              "</button>"
            : '<a class="btn lineb" target="_blank" rel="noopener noreferrer" href="' +
              href +
              '">Get ' +
              n +
              "</a>",
        )
        .join("");
  if (!d.open) d.showModal();
}
let listenerCleanup = () => {};
async function connect(i) {
  const [, w] = providers()[i];
  await w.connect();
  listenerCleanup();
  wallet = w;
  const changed = () => {
    if (!w.publicKey) wallet = null;
    frame(current()[0]);
    window.dispatchEvent(new Event("satpack-wallet"));
  };
  w.on?.("accountChanged", changed);
  w.on?.("disconnect", changed);
  listenerCleanup = () => {
    w.removeListener?.("accountChanged", changed);
    w.removeListener?.("disconnect", changed);
  };
  $("#walletDialog").close();
  changed();
}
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
  return officialCard(
    officialMint,
    record,
    record && people.find((p) => p.id === record.id),
  );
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
          "Confirmed SatPack launches appear here with their contributor and reward vault.",
          btn("#/create", "Create a coin"),
        );
}
const steps =
  '<div class="steps">' +
  [
    [
      "create",
      "Create a coin",
      "Add the name, ticker and artwork. Choose a Bitcoin Core contributor or a Bitcoin quantum researcher.",
    ],
    [
      "market",
      "Trade against WBTC",
      "The coin launches on the pump.fun bonding curve with WBTC as its quote asset.",
    ],
    [
      "vaults",
      "Fund a contributor",
      "100% of the creator share is assigned to the selected contributor’s GitHub reward vault.",
    ],
  ]
    .map(
      ([i, t, b]) =>
        '<article class="stepcard"><span class="tileicon">' +
        icon(i) +
        "</span><h3>" +
        t +
        "</h3><p>" +
        b +
        "</p></article>",
    )
    .join("") +
  "</div>";
const metric = (val, cap) =>
  '<div class="metric"><b>' + val + "</b><small>" + cap + "</small></div>";
function home() {
  const fan = [people[0], people[1], people[4]]
    .map(
      (p, i) =>
        '<a class="portraitcard pc' +
        i +
        '" href="' +
        personLink(p) +
        '">' +
        avatar(p, "portrait") +
        '<div class="cap"><strong>' +
        esc(p.name) +
        "</strong><small>@" +
        esc(p.login) +
        "</small></div></a>",
    )
    .join("");
  return (
    '<section class="hero"><div><span class="kicker">Bitcoin contributor launchpad</span><h1>Launch a coin.<br><span class="hl">Fund a Bitcoin Core dev.</span></h1><p>Pair your pump.fun launch with a Bitcoin Core contributor or a Bitcoin quantum researcher. Their vault receives 100% of creator rewards in WBTC. Our aim is to fund research toward a quantum-resistant Bitcoin.</p><div class="actions">' +
    btn("#/create", "Create a coin", true) +
    btn("#/contributors", "Meet the contributors") +
    '</div></div><div class="fan">' +
    fan +
    '</div></section><div class="metrics">' +
    metric(people.length, "Listed contributors") +
    metric("WBTC", "Trading pair quote") +
    metric("100%", "Creator share to contributor") +
    "</div>" +
    section(
      "Launch board",
      "Browse WBTC markets and the contributors selected for creator rewards.",
      "<home-market data-board></home-market>",
      more("#/launches", "View board"),
    ) +
    section(
      "Meet the contributors",
      "Explore public code, quantum research and the vault linked to each person.",
      '<div class="cards">' +
        [
          ...people.filter((p) => p.maintainerSource).slice(0, 3),
          ...people.filter((p) => p.research).slice(0, 3),
        ]
          .map(card)
          .join("") +
        "</div>",
      more("#/contributors", "View all"),
    ) +
    section("How it works", "", steps, more("#/docs", "Read the guide")) +
    section(
      "Why Bitcoin research?",
      "SatPack directs creator rewards to Bitcoin Core contributors and Bitcoin quantum researchers. One reason is the long-term challenge of keeping signatures secure as quantum computing advances. Contributors decide how to use their rewards.",
      '<div class="links">' +
        out("https://github.com/bitcoin/bips", "Explore Bitcoin proposals") +
        "</div>",
    )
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
  const wanted = new URLSearchParams(location.hash.split("?")[1]).get("group");
  directoryGroup = Object.hasOwn(groups, wanted) ? wanted : "all";
  return (
    heading(
      v ? "Reward ledger" : "Contributor directory",
      v ? "Reward vaults." : "Meet the contributors.",
      v
        ? "Every listed GitHub account maps to one public reward vault. Projects selecting the same person share that destination."
        : "Explore Bitcoin Core development and Bitcoin quantum research. Each profile links the work and identity behind its reward vault.",
    ) +
    '<div class="people-filters" aria-label="Support direction">' +
    Object.entries({ all: "Everyone", ...groups })
      .map(([key, label]) => {
        const count =
          key === "all"
            ? people.length
            : people.filter((p) => p.groups.includes(key)).length;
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
      ["featured", "Directory order"],
      ["name", "Name A–Z"],
    ]) +
    '<div id="results"></div>'
  );
}
function renderDirectory(v) {
  const q = ($("#search")?.value || "").trim().toLowerCase(),
    a = people.filter(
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
        a.map((p) => card(p, directoryGroup)).join("") +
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
    ? '<p class="note">No confirmed SatPack launches in the loaded records.</p>'
    : boardState === "error"
      ? '<p class="note">Launch records are temporarily unavailable.</p>'
      : '<p class="note">Checking public launch records…</p>';
const faq = (q, a, open = false) =>
  "<details " +
  (open ? "open" : "") +
  "><summary>" +
  q +
  "</summary><p>" +
  a +
  "</p></details>";
function guide() {
  return (
    heading(
      "SatPack guide",
      "How SatPack works.",
      "From a coin’s first block to the contributor’s reward vault.",
    ) +
    section("The launch path", "", steps) +
    '<div class="workspace docs"><div class="panel"><h2>Launching and trading</h2>' +
    faq(
      "What do I need to launch?",
      "A Solana wallet, SOL for account rent and network fees, artwork and a contributor. Enter an optional first buy in SOL. The launch transaction converts that SOL to Wormhole WBTC. Review the mint, recipient and budget before signing.",
      true,
    ) +
    faq(
      "Where does my coin launch?",
      "The site constructs pump.fun mainnet instructions. Creation starts on a WBTC bonding curve. A graduated coin can migrate to a PumpSwap market. Open a confirmed launch to inspect its receipt or trade on pump.fun.",
    ) +
    faq(
      "Which fees go to the contributor?",
      "The selected GitHub vault receives 100% of the creator portion. Pump protocol fees and any liquidity-provider fees have separate destinations. The creator-fee rate is set by the protocol. The split is fixed during the launch transaction.",
    ) +
    faq(
      "What is the optional first buy?",
      "Enter the SOL you want to spend. An Orca swap converts it to WBTC inside the launch transaction. The minimum WBTC output funds your first buy after the fee split locks. Extra WBTC stays in your wallet. The trade reverts if the 0.5% slippage limit is breached. Enter zero to skip the swap and first buy.",
    ) +
    faq(
      "Why might my wallet show a setup transaction?",
      "Your wallet may first create a reusable address lookup table and the token accounts needed for a SOL first buy. You review their fees and rent before signing. The launch transaction creates the coin, locks the split and executes your optional first buy together. Wallet rejection or a failed simulation leaves that launch unsubmitted.",
    ) +
    '</div><div class="panel"><h2>Contributors and vaults</h2>' +
    faq(
      "How do I claim WBTC?",
      "Open your vault, follow the link to Pump Rewards, sign in and link your GitHub account. Pump verifies the identity and authorizes the payout. X links on SatPack help visitors find public profiles.",
      true,
    ) +
    faq(
      "Is the vault a Bitcoin address?",
      "Settlement uses Wormhole-wrapped WBTC on Solana. Every GitHub user ID maps to a single Pump social-fee program address, with a token account for this WBTC mint.",
    ) +
    faq(
      "How does this support quantum research?",
      "SatPack aims to support the people who can help Bitcoin adapt to long-term risks, including quantum computing. Contributors retain discretion over claimed rewards. The directory links code, published research and public identity sources. People listed in both categories share a single reward vault based on their GitHub numeric ID.",
    ) +
    faq(
      "How are board entries verified?",
      "SatPack checks the confirmed creation receipt, the WBTC bonding curve and a locked allocation of all creator rewards to the listed GitHub vault. Failed or unrelated launches do not qualify.",
    ) +
    "</div></div>" +
    section(
      "Source material",
      "",
      '<div class="links">' +
        out("https://bitcoincore.org/en/about/", "Bitcoin Core") +
        out(
          "https://github.com/pump-fun/pump-public-docs",
          "Pump program documentation",
        ) +
        out(
          "https://github.com/bitcoin/bips",
          "Bitcoin Improvement Proposals",
        ) +
        out(
          "https://solscan.io/token/3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
          "WBTC quote mint",
        ) +
        "</div>",
    )
  );
}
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
  const image = demo ? previewArt(a) : a.official ? "./mark.svg" : "";
  return (
    '<header class="intro token-intro"><span class="kicker">' +
    (demo
      ? "Simulated launch · Market preview"
      : a.official
        ? "Official token"
        : "Confirmed SatPack launch") +
    '</span><div class="coin-title"><span class="token-mark"' +
    (!image && a.uri ? ' data-art-uri="' + esc(a.uri) + '"' : "") +
    ">" +
    (image
      ? '<img src="' + esc(image) + '" alt="">'
      : esc((a.symbol || a.name).slice(0, 2))) +
    "</span><div><h1>" +
    esc(a.name) +
    ".</h1><p>" +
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
  return (
    '<div class="detail-market"><price-chart class="panel" ' +
    (a.slug ? 'data-preview="' + esc(a.slug) : 'data-mint="' + esc(a.mint)) +
    '"></price-chart>' +
    media +
    "</div>"
  );
}
async function officialPage() {
  if (!officialMint)
    return (
      tokenHeader(
        { name: "SatPack", official: true },
        "Awaiting the official Solana mint",
      ) +
      tradeStrip({ official: true }, false) +
      '<section class="panel"><h2>Price chart</h2><p class="chart-empty">Price history will appear when the official token has a confirmed market.</p></section>'
    );
  const record = records.find((r) => r.mint === officialMint);
  if (record) return coinPage(record);
  const a = { name: "SatPack", official: true, mint: officialMint };
  return (
    tokenHeader(a, "Official Solana token") +
    "<div data-official-trade>" +
    tradeStrip(a, false) +
    "</div>" +
    chartAndMarket(
      a,
      '<div id="coinMedia">' + marketPanel(a, {}, null) + "</div>",
    ) +
    '<div class="actions">' +
    out("https://solscan.io/token/" + a.mint, "View token on Solscan") +
    "</div>"
  );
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
  return (
    tokenHeader(
      a.mint && a.mint === officialMint ? { ...a, official: true } : a,
      "$" + a.symbol + " · WBTC · " + p.name,
    ) +
    tradeStrip(a, !demo) +
    chartAndMarket(a, media) +
    '<div class="workspace"><div class="panel"><h2>Launch record</h2>' +
    rows([
      ["Quote", "WBTC"],
      ["Market", a.complete ? "Curve completed" : "Bonding curve"],
      ["Creator rewards", "100% to " + esc(p.name)],
      [demo ? "Example launch date" : "Created", shortDate(a.at * 1000)],
    ]) +
    recordControls +
    '</div><div class="panel"><h2>Reward destination</h2>' +
    card(p) +
    '<div class="actions">' +
    btn(vaultLink(p), "Inspect vault") +
    "</div>" +
    fees +
    "</div></div>"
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
  const p = people.find(
    (p) => p.login.toLowerCase() === String(id).toLowerCase(),
  );
  const label =
    {
      home: "Overview",
      launches: "Launch board",
      contributors: "Contributors",
      vaults: "Reward vaults",
      create: "Create a coin",
      contributor: p?.name || "Contributor",
      vault: "Contributor vault",
      coin: "Launch details",
      preview: "Market preview",
      official: "Official token",
      docs: "Guide",
    }[route] || "Page";
  document.title = label + " · SatPack";
  let html;
  try {
    switch (route) {
      case "home":
        html = home();
        break;
      case "launches":
        html = boardPage();
        break;
      case "create":
        createModule = await import("./create.js");
        html = createModule.page(people);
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
        html = guide();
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
          btn("#/", "Overview"),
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
  $("#content").innerHTML =
    html +
    '<footer class="footer"><span>SatPack · Independent Bitcoin contributor launchpad</span><a href="#/docs">Protocol guide</a></footer>';
  hydrateLaunchCards();
  if (route === "home") updateHomeMarket();
  if (route === "official" && officialMint) {
    const mint = officialMint;
    const record = records.find((r) => r.mint === mint);
    coinExtras(record || { name: "SatPack", mint }, generation).catch(() => {});
    if (!record)
      protocol()
        .then((api) => api.isPumpMint(mint))
        .then((listed) => {
          if (listed && generation === token && $("[data-official-trade]"))
            $("[data-official-trade]").innerHTML = tradeStrip({ mint }, true);
        })
        .catch(() => {});
  }
  if (route === "coin" && detail?.signature === id)
    coinExtras(detail, generation).catch(() => {});
  if (route === "create")
    createModule.mount({
      people,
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
    $("[data-official-trade]") &&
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
        })
        .catch(() => (boardState = "error"))
        .finally(patch),
      api
        .balances(people)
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
    if (el.hasAttribute("data-provider")) await connect(+el.dataset.provider);
    if (el.hasAttribute("data-disconnect")) {
      await wallet?.disconnect();
      wallet = null;
      listenerCleanup();
      $("#walletDialog").close();
      frame(current()[0]);
      window.dispatchEvent(new Event("satpack-wallet"));
    }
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
window.addEventListener("hashchange", () => {
  window.scrollTo(0, 0);
  render();
});
window.addEventListener("satpack-mint-changed", () => {
  const [route] = current();
  if (route === "home") updateHomeMarket();
  if (route === "official") render();
  if (route === "launches" && $("#results")) showBoard();
});
window.addEventListener("satpack-launched", () => refresh());
await render();
refresh().catch(() => {
  boardState = "error";
  balError = true;
  patch();
});
setInterval(() => {
  if (document.visibilityState === "visible") refresh().catch(() => {});
}, 60000);
