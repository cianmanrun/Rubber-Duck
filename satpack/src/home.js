import { avatar, btn, esc, more, out, personLink, section } from "./ui.js";
import { personCard } from "./directory.js";
import { steps } from "./guide.js";

const metric = (val, cap, key) =>
  '<div class="metric"><b' + (key ? ' data-impact="' + key + '"' : '') + '>' +
  val + "</b><small>" + cap + "</small></div>";
export function home(people, market = "") {
  // The portrait cards are layered left, right, then center.
  const fan = ["achow101", "sipa", "adam3us"]
    .map((login) => people.find((person) => person.login === login))
    .map(
      (p, i) =>
        '<a class="portraitcard pc' +
        i +
        '" href="' +
        personLink(p) +
        '"><div class="portrait-face">' +
        avatar(p, "portrait") +
        '<div class="cap"><strong>' +
        esc(p.name) +
        "</strong><small>@" +
        esc(p.login) +
        "</small></div></div></a>",
    )
    .join("");
  return (
    '<section class="hero"><div><span class="kicker">Bitcoin contributor launchpad</span><h1>Launch a coin.<br><span class="hl">Fund a Bitcoin Core dev.</span></h1><p>Pair your pump.fun launch with a Bitcoin Core contributor or a Bitcoin quantum researcher. Their vault receives 100% of creator rewards in WBTC. Our aim is to fund research toward a quantum-resistant Bitcoin.</p><div class="actions">' +
    btn("#/create", "Create a coin", true) +
    btn("#/contributors", "Meet the contributors") +
    '</div></div><div class="fan">' +
    fan +
    '</div></section><div class="metrics">' +
    metric(people.filter(p => p.groups.includes("core")).length, "Bitcoin Core contributors listed") +
    metric("—", "Community tokens launched", "launches") +
    metric("—", "Creator rewards earned (WBTC)", "rewards") +
    "</div>" +
    section(
      "Launch board",
      "Browse WBTC markets and the contributors selected for creator rewards.",
      '<home-market data-board>' + market + '</home-market>',
      more("#/launches", "View board"),
    ) +
    section(
      "Meet the contributors",
      "Explore Bitcoin Core development and post-quantum research.",
      '<div class="cards">' +
        people.slice(0, 6).map((p) => personCard(p)).join("") +
        "</div>",
      more("#/contributors", "View all"),
    ) +
    section("How it works", "", steps, more("#/docs", "Read the guide")) +
    section(
      "Why Bitcoin research?",
      "BitPack directs creator rewards to Bitcoin Core contributors and Bitcoin quantum researchers. One reason is the long-term challenge of keeping signatures secure as quantum computing advances. Contributors decide how to use their rewards.",
      '<div class="links">' +
        out("https://github.com/bitcoin/bips", "Explore Bitcoin proposals") +
        "</div>",
    )
  );
}

export function marketTrack(cards = "", preview = false) {
  return (
    '<p class="preview-note"' + (preview ? "" : " hidden") +
    '><b>Market preview</b> · Simulated projects and prices.</p>' +
    '<div class="home-track" role="region" aria-label="Launch markets, official token first">' +
    cards + '</div><div class="carousel-controls" hidden>' +
    '<button type="button" data-toggle>Pause</button></div>'
  );
}
