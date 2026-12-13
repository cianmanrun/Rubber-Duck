import { esc, out, rows } from "./ui.js";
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
      ? "Core maintainer"
      : p.groups.includes("core")
        ? "Core contributor"
        : "",
    p.research?.role,
  ]
    .filter(Boolean)
    .join(" · ");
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
        " · draft proposal</small>" +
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
const declaration = (p) =>
  "I confirm my SatPack directory profile at https://cianmanrun.github.io/Rubber-Duck/ for GitHub user ID " +
  p.id +
  ".";
export function identityPanel(p) {
  return (
    '<section class="panel"><h2>Identity & sources</h2>' +
    rows([
      [
        "GitHub identity",
        out(
          "https://api.github.com/user/" + p.id,
          "@" + p.login + " · #" + p.id,
        ),
      ],
      ["Listed under", p.groups.map((k) => groups[k]).join("<br>")],
      ["Profile image", out(p.portraitSource.url, p.portraitSource.label)],
      ...(p.xSource
        ? [["X account source", out(p.xSource, "View source")]]
        : []),
      [
        "Personal confirmation",
        "<span data-confirmation>Checking public record…</span>",
      ],
    ]) +
    '<details class="profile-proof"><summary>How to confirm this profile</summary><p>The contributor can publish the line below in <code>satpack-profile.txt</code> on the default branch of their public <code>' +
    esc(p.login) +
    "/" +
    esc(p.login) +
    '</code> GitHub profile repository. SatPack checks the repository owner’s numeric ID.</p><p class="code">' +
    esc(declaration(p)) +
    "</p><p>To withdraw WBTC, verify the linked GitHub account separately in Pump Rewards.</p></details></section>"
  );
}
export async function checkConfirmation(p) {
  const json = async (url) => {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(7000),
      credentials: "omit",
    });
    if (r.status === 404) return null;
    if (!r.ok) throw Error("GitHub unavailable");
    return r.json();
  };
  try {
    const repo = await json(
      "https://api.github.com/repos/" + p.login + "/" + p.login,
    );
    if (!repo || String(repo.owner?.id) !== p.id)
      return "No public confirmation";
    const file = await json(
      "https://api.github.com/repositories/" +
        repo.id +
        "/contents/satpack-profile.txt",
    );
    if (
      !file ||
      file.type !== "file" ||
      file.encoding !== "base64" ||
      file.size > 500 ||
      atob(file.content).trim() !== declaration(p)
    )
      return "No public confirmation";
    return out(
      "https://github.com/" +
        p.login +
        "/" +
        p.login +
        "/blob/" +
        encodeURIComponent(repo.default_branch) +
        "/satpack-profile.txt",
      "Confirmed by contributor",
    );
  } catch {
    return "Verification unavailable";
  }
}
