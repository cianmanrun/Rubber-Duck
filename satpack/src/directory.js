import { avatar, btn, esc, out, personLink, personSocials, rows, short, socialLink, vaultLink } from "./ui.js";
export const groups = {
  core: "Bitcoin Core Contributors",
  quantum: "Bitcoin Quantum Researchers",
};
export function groupOptions(selected, allLabel) {
  return (
    '<option value="">' +
    esc(allLabel) +
    "</option>" +
    Object.entries(groups)
      .map(
        ([key, label]) =>
          '<option value="' +
          key +
          '" ' +
          (key === selected ? "selected" : "") +
          ">" +
          label +
          "</option>",
      )
      .join("")
  );
}
export function recipients(people, group) {
  return people.filter((p) => p.groups.includes(group));
}
export function personOptions(people, group, login) {
  return (
    '<option value="">Choose a recipient</option>' +
    recipients(people, group)
      .map(
        (p) =>
          '<option value="' +
          esc(p.login) +
          '" ' +
          (p.login === login ? "selected" : "") +
          ">" +
          esc(p.name) +
          " · @" +
          esc(p.login) +
          "</option>",
      )
      .join("")
  );
}
export function roleText(p) {
  return [
    p.maintainerSource
      ? "Bitcoin Core maintainer"
      : p.groups.includes("core")
        ? "Bitcoin Core contributor"
        : "",
    p.research?.role || (p.groups.includes("quantum") ? "Bitcoin quantum researcher" : ""),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function personCard(p, group) {
  return (
    '<article class="person">' + avatar(p) +
    '<div><a class="person-name" href="' + personLink(p, group) + '"><b>' +
    esc(p.name) + "</b></a>" +
    (p.login
      ? "<small>@" + esc(p.login) + "</small>"
      : '<small class="pairing-note" title="No GitHub account listed · Reward pairing unavailable">GitHub unlisted · No pairing</small>') +
    '<span class="directory-role">' + esc(roleText(p)) + "</span>" +
    personSocials(p) + "</div></article>"
  );
}
export function contributorCards(people, group) {
  return '<div class="cards contributor-cards">' +
    people.map((person) => personCard(person, group)).join("") +
    "</div>";
}
export function profileHeader(person, isVault, group) {
  const title = person.name + (isVault && person.id ? "’s vault." : ".");
  const accounts = person.login || person.x ? personSocials(person, true) : "";
  let actions = "";
  if (person.id) {
    const create = "#/create?contributor=" + person.login +
      (person.groups.includes(group) ? "&group=" + group : "");
    actions = '<div class="actions">' +
      btn(create, "Launch for " + person.name.split(" ")[0], true) +
      (isVault ? btn(personLink(person, group), "Contributor profile")
        : btn(vaultLink(person, group), "View reward vault")) + "</div>";
  }
  return '<header class="intro"><div class="profile-heading">' + avatar(person) +
    '<div><h1>' + esc(title) + '</h1><p class="labels">' + esc(roleText(person)) +
    "</p></div></div>" +
    (accounts || actions ? '<div class="profile-toolbar">' + accounts + actions + "</div>" : "") +
    "</header>";
}
export function workPanel(p) {
  const items = p.work.map(
    (w) =>
      '<div class="evidence"><small>' +
      esc(w.label) +
      "</small>" +
      out(w.url, w.title) +
      "</div>",
  );
  if (p.commit)
    items.push(
      '<div class="evidence"><small>Bitcoin Core · commit record</small>' +
        out(p.commit, p.title) +
        "</div>",
    );
  if (p.research)
    items.unshift(
      '<div class="evidence"><small>' +
        esc(p.research.role) +
        " · research record</small>" +
        out(p.research.url, p.research.title) +
        "<p>" +
        esc(p.research.detail) +
        "</p></div>",
    );
  if (p.maintainerSource)
    items.push(
      '<div class="evidence"><small>Core maintainer · public signing-key record</small>' +
        out(p.maintainerSource, "Trusted merge key") +
        "</div>",
    );
  return (
    '<article class="panel"><h2>Contributions & research</h2>' +
    items.join("") +
    "</article>"
  );
}
export function identityPanel(p) {
  return (
    '<section class="panel"><h2>Identity & sources</h2>' +
    rows([
      [
        "GitHub identity",
        p.login ? '<span class="identity-account">' +
          socialLink(
            "github",
            "https://github.com/" + p.login,
            p.name + " on GitHub",
          ) +
          out("https://github.com/" + p.login, "@" + p.login) +
          (p.id ? " · " + out("https://api.github.com/user/" + p.id, "#" + p.id) : "") +
          "</span>" : "No account listed",
      ],
      ...(p.githubContext ? [["Account use", esc(p.githubContext)]] : []),
      ["Listed under", p.groups.map((k) => groups[k]).join("<br>")],
      ...(p.identitySource
        ? [["Identity source", out(p.identitySource, "Public identity record")]]
        : []),
      ...(p.portraitSource ? [[
        "Profile image",
        p.x && p.portraitSource.url === "https://x.com/" + p.x
          ? socialLink(
              "x",
              p.portraitSource.url,
              p.name + "’s X profile image (@" + p.x + ")",
            )
          : out(p.portraitSource.url, p.portraitSource.label),
      ]] : p.image ? [] : [[
        "Default profile image",
        out("https://commons.wikimedia.org/wiki/File:Bitcoin.svg", "Bitcoin logo · Wikimedia Commons"),
      ]]),
      ...(p.xSource
        ? [["X account source", out(p.xSource, "View source")]]
        : []),
    ]) +
    "</section>"
  );
}

export function claimMark(history, detailed = false) {
  const sig = history?.signature;
  const label = sig ? "WBTC claim confirmed" : history ? "No WBTC claim recorded" : "Claim history unavailable";
  const mark = '<span class="claim-mark' + (sig ? ' claimed' : '') + '" role="img" aria-label="' + label +
    '" title="' + label + '"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg></span>';
  if (!detailed) return mark;
  return '<span class="claim-detail">' + (sig ? out("https://solscan.io/tx/" + sig, label) : label) + mark + '</span>';
}

export function vaultDirectoryRow(person, href, earned, balance, addresses, history) {
  return (
    '<a class="vaultrow" href="' +
    esc(href) +
    '"><div class="vault-owner">' +
    avatar(person) +
    "<span><b>" +
    esc(person.name) +
    "</b><small>@" +
    esc(person.login) +
    '</small><small class="vault-address-line" title="' + esc(addresses.wbtc) + '">WBTC vault · <code>' +
    esc(short(addresses.wbtc)) + '</code></small><small class="vault-address-line" title="' +
    esc(addresses.owner) + '">Solana rewards account · <code>' + esc(short(addresses.owner)) + '</code></small></span></div>' +
    '<span class="vault-figure"><small>Earned on BitPack</small><b data-recipient-earned="' +
    esc(person.id) + '">' + esc(earned) + '</b></span>' +
    '<span class="vault-figure"><small>Vault balance</small><b>' +
    esc(balance) +
    '</b></span>' + claimMark(history) + '</a>'
  );
}
