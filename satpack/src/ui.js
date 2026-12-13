export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const paths = {
  home: "M3 10 12 3l9 7v10H4z M9 20v-6h6v6",
  launches: "M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z",
  create: "M12 4v16 M4 12h16",
  people:
    "M16 20H3v-2a6 6 0 0 1 12 0v2 M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 8 M18 14a6 6 0 0 1 4 5",
  vaults:
    "M3 5h18v15H3z M6 9h1 M6 15h1 M17 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M20 9h1 M20 16h1",
  docs: "M4 4h7l1 2 1-2h7v15h-7l-1 2-1-2H4z M12 6v13",
  arrow: "M4 12h15 M13 6l6 6-6 6",
  ext: "M7 17 19 5 M9 5h10v10",
  wallet: "M3 7h16v13H3z M3 7l14-4v4 M15 12h6v4h-6z",
  box: "m3 7 9-5 9 5-9 5z M3 7v10l9 5 9-5V7 M12 12v10",
  flow: "M4 6h11a4 4 0 0 1 0 8H9 M12 11l-3 3 3 3 M4 20h14",
  shield: "m12 2 8 4v5c0 6-5 10-8 11-3-1-8-5-8-11V6z M8 12l3 3 5-6",
  search: "M14 14l7 7 M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  github:
    "M7 20v-4c-4-1-5-4-4-7l1-2V4l4 2a13 13 0 0 1 8 0l4-2v3l1 2c1 3 0 6-4 7v4",
  copy: "M8 8h12v13H8z M4 16V3h12",
  btc: "M8 5v15 M6 6h8a3 3 0 0 1 0 6H8 M13 12h2a3 3 0 0 1 0 6H6 M10 3v3 M13 3v3 M10 18v3 M13 18v3",
};
export const icon = (k) =>
  '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  (paths[k] || paths.arrow) +
  '"/></svg>';
export const out = (url, label) =>
  '<a class="textlink" target="_blank" rel="noopener noreferrer" href="' +
  esc(url) +
  '">' +
  esc(label) +
  " ↗</a>";
export const btn = (url, label, primary = false) =>
  '<a class="btn ' +
  (primary ? "duckb" : "lineb") +
  '" href="' +
  esc(url) +
  '">' +
  esc(label) +
  icon("arrow") +
  "</a>";
export const heading = (eye, title, description = "") =>
  '<header class="intro"><span class="kicker">' +
  eye +
  "</span><h1>" +
  title +
  "</h1><p>" +
  description +
  "</p></header>";
export const section = (name, desc, content, link = "") =>
  '<section class="section"><div class="sectionhead"><div><h2>' +
  name +
  "</h2>" +
  (desc ? "<p>" + desc + "</p>" : "") +
  "</div>" +
  link +
  "</div>" +
  content +
  "</section>";
export const more = (url, t) =>
  '<a class="more" href="' + url + '">' + t + icon("arrow") + "</a>";
const directoryQuery = (p, group) =>
  p.groups.includes(group) ? "?group=" + group : "";
export const personLink = (p, group) =>
  "#/contributor/" + p.login + directoryQuery(p, group);
export const vaultLink = (p, group) =>
  "#/vault/" + p.login + directoryQuery(p, group);
export const avatar = (p, cls = "avatar") =>
  '<img class="' +
  cls +
  '" src="./' +
  esc(p.image) +
  '" alt="" width="48" height="48">';
export const card = (p, group) =>
  '<a class="person" href="' +
  personLink(p, group) +
  '">' +
  avatar(p) +
  "<div><b>" +
  esc(p.name) +
  "</b><small>@" +
  esc(p.login) +
  "</small>" +
  (p.maintainerSource
    ? '<span class="directory-role">Core maintainer</span>'
    : "") +
  (p.research
    ? '<span class="directory-role">' + esc(p.research.role) + "</span>"
    : "") +
  '</div><span class="arrow">↗</span></a>';
export const rows = (items) =>
  '<dl class="rows">' +
  items
    .map(([a, b]) => "<div><dt>" + a + "</dt><dd>" + b + "</dd></div>")
    .join("") +
  "</dl>";
export const empty = (title, body, action = "") =>
  '<div class="empty"><span class="tileicon">' +
  icon("box") +
  "</span><div><h3>" +
  title +
  "</h3><p>" +
  body +
  "</p></div>" +
  action +
  "</div>";
export const short = (a) => (a ? a.slice(0, 5) + "…" + a.slice(-5) : "");
export const shortDate = (n) =>
  new Date(n).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export const safeHTTP = (s) => {
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
  } catch {
    return "";
  }
};
export const logo =
  '<img class="mark" src="./mark.svg" alt=""><span><b>SatPack</b><span>Bitcoin launchpad</span></span>';
