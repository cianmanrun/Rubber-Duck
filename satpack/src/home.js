import { avatar, btn, esc, more, out, personLink, section } from "./ui.js";
import { groups, contributorCards } from "./directory.js";
import { faq, steps } from "./guide.js";
import snapshot from "./launch-snapshot.json" with { type: "json" };
import { formatWBTC } from "./amounts.js";

const metric = (val, cap, key) =>
  '<div class="metric"><b' + (key ? ' data-impact="' + key + '"' : '') +
  (key === "rewards" && String(val).length >= 9 ? ' class="long-value"' : '') + '>' +
  val + "</b><small>" + cap + "</small></div>";
export function home(people, market = "") {
  const verified = Object.hasOwn(snapshot, "officialMint") ? snapshot.records.filter(r => r.mint !== snapshot.officialMint) : null;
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
    '<section class="hero"><div><span class="kicker">Bitcoin contributor launchpad</span><h1>Launch a coin.<br><span class="hl">Fund a Bitcoin Core dev.</span></h1><p>Send 100% of your pump.fun creator rewards in WBTC to a Bitcoin Core contributor or a researcher working on post-quantum security for Bitcoin, Solana or Ethereum.</p><div class="actions">' +
    btn("#/create", "Create a coin", true) +
    btn("#/contributors", "Meet the contributors") +
    '</div></div><div class="fan">' +
    fan +
    '</div></section><div class="metrics">' +
    metric(people.filter((p) => p.groups.includes("core") || p.groups.includes("quantum")).length, "Bitcoin Core contributors &amp; quantum researchers") +
    metric(verified?.length ?? "—", "Community tokens launched", "launches") +
    metric(verified ? formatWBTC(verified.reduce((sum, r) => sum + BigInt(r.earned), 0n)).replace(/\.?0+$/, "") || "0" : "—", "Creator rewards earned (WBTC)", "rewards") +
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
      contributorCards(people.slice(0, 6)),
      more("#/contributors", "View all"),
    ) +
    section("Post-quantum research", "Explore the people designing and testing quantum-resistant signatures across networks.",
      '<div class="research-directions">' + ["solana", "ethereum"].map((key) =>
        '<a class="panel" href="#/contributors?group=' + key + '"><b>' + groups[key] + '</b><p>' +
        people.filter((p) => p.groups.includes(key)).length + ' contributor profiles</p></a>'
      ).join("") + '</div>') +
    section("How it works", "", steps, more("#/docs", "Read the guide")) +
    section(
      "FAQ",
      "",
      faq(
        "Why support Bitcoin contributors?",
        "Bitcoin Core contributors maintain the software, and researchers are exploring how Bitcoin signatures can stay secure as quantum computing advances. BitPack lets each coin support one of these people. Contributors decide how to use their rewards. " +
          out("https://github.com/bitcoin/bips", "Explore Bitcoin proposals"),
        true,
      ) +
      faq(
        "Can I launch with SOL if my coin trades against WBTC?",
        "Yes. Connect a Solana wallet, add your coin details and choose a contributor. Your coin launches through pump.fun with a WBTC pair. If you make a first buy, enter the amount in SOL.",
      ) +
      faq(
        "Who gets the creator rewards?",
        "The contributor you choose receives 100% of your coin’s creator rewards in WBTC. If several coins choose the same person, their rewards go to the same vault.",
      ) +
      faq(
        "How does a contributor claim their WBTC?",
        "Sign in to Pump Rewards and link the GitHub account listed on your BitPack profile. Review your receiving wallet and confirm the claim. You can keep the WBTC or open your BitPack vault for an optional conversion to native BTC delivered to your Bitcoin address.",
      ) +
      faq(
        "Can I change the contributor after launch?",
        "The reward recipient is permanent once the launch is confirmed. Check the contributor’s name and GitHub handle before you sign the launch transaction.",
      ),
    )
  );
}

export function marketTrack(cards = "") {
  return (
    '<div class="home-track" role="region" aria-label="Launch markets, official token first">' +
    cards + '</div><div class="carousel-controls" hidden>' +
    '<button type="button" data-toggle>Pause</button></div>'
  );
}
