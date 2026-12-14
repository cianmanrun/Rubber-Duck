import { avatar, btn, copyAddress, esc, out, personLink, personSocials, rows, socialLink, vaultLink } from "./ui.js";
import { groups } from "./directions.js";
export { groups };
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
export function roleText(p, group) {
  if (p.researchByGroup?.[group]) return p.researchByGroup[group].role;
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
    '<span class="directory-role">' + esc(roleText(p, group)) + "</span>" +
    personSocials(p) + "</div></article>"
  );
}
export function contributorCards(people, group) {
  return '<div class="cards contributor-cards">' +
    people.map((person) => personCard(person, group)).join("") +
    "</div>";
}
function signInBadge(person) {
  return person.reportedSignIn === true
    ? '<span class="signin-badge">Signed in <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3.2 3.3 6.8-7"/></svg></span>'
    : "";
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
    '<div><h1>' + esc(title) + '</h1><p class="labels">' + esc(roleText(person, group)) +
    "</p>" + signInBadge(person) + "</div></div>" +
    (accounts || actions ? '<div class="profile-toolbar">' + accounts + actions + "</div>" : "") +
    "</header>";
}
export function workPanel(p, group) {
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
  const active = p.researchByGroup?.[group] || p.research;
  const research = [...new Set([active, p.research, ...Object.values(p.researchByGroup || {})])].filter(Boolean);
  items.unshift(...research.map((r) =>
    '<div class="evidence"><small>' + esc(r.role) + ' &middot; ' +
    esc(r.stage || "Research record") + '</small>' + out(r.url, r.title) +
    '<p>' + esc(r.detail) + '</p></div>'
  ));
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
  if (sig) {
    return '<a class="claim-detail confirmed-claim" href="https://solscan.io/tx/' + esc(sig) +
      '" target="_blank" rel="noopener noreferrer" aria-label="Claimed WBTC ? View Solana receipt">Claimed' +
      '<span class="claim-mark claimed" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m3.5 8 3 3 6-6"/></svg></span></a>';
  }
  const label = history ? "No WBTC claim recorded" : "Claim history unavailable";
  const mark = '<span class="claim-mark" role="img" aria-label="' + label + '" title="' + label + '"></span>';
  return detailed ? '<span class="claim-detail">' + label + mark + '</span>' : mark;
}

export function vaultDirectoryRow(person, href, balance, address, history, readAt) {
  return (
    '<article class="vaultrow"><div class="vault-owner">' +
    avatar(person) +
    '<span><a class="vault-person" href="' + esc(href) + '"><b>' + esc(person.name) +
    '</b><small>@' + esc(person.login) + '</small></a>' + signInBadge(person) + '</span></div>' +
    '<span class="vault-destination"><small>WBTC vault address</small><a href="https://solscan.io/account/' +
    esc(address) + '" target="_blank" rel="noopener noreferrer"><code>' + esc(address) + '</code></a> ' + copyAddress(address, person.name + ' WBTC vault address') + '</span>' +
    '<span class="vault-figure"><small>Unclaimed WBTC</small><b' +
    (readAt ? ' title="Balance checked ' + esc(new Date(readAt).toISOString()) + '"' : '') + '>' +
    esc(balance) + '</b></span>' + claimMark(history) + '</article>'
  );
}
