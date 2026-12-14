import checkpoint from "./rewards-checkpoint.json" with { type: "json" };
import { formatWBTC } from "./amounts.js";
import { esc, out } from "./ui.js";
import { official } from "./official-token.js";

const url =
  "https://raw.githubusercontent.com/cianmanrun/Rubber-Duck/ledger-data/rewards.json";
let data = checkpoint,
  attempt = 0,
  request;
const signature = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;
const nonnegative = (n) => typeof n === "string" && /^\d+$/.test(n);
const receipt = (r) =>
  signature.test(r.signature) &&
  Number.isSafeInteger(r.time) &&
  nonnegative(r.raw);
function valid(d) {
  return (
    d?.version === 1 &&
    d.official?.mint === official.mint &&
    Number.isSafeInteger(d.official.time) &&
    Number.isSafeInteger(d.official.slot) &&
    nonnegative(d.official.pending) &&
    Array.isArray(d.official.rows) &&
    d.official.rows.every(receipt) &&
    Number.isSafeInteger(d.weekly?.slot) &&
    Number.isSafeInteger(d.weekly.time) &&
    d.weekly.projects &&
    Object.values(d.weekly.projects).every(
      (p) => Array.isArray(p.events) && p.events.every(receipt),
    )
  );
}
export async function refreshRewardIndex(force = false) {
  if (request || (!force && Date.now() - attempt < 45000)) return request;
  attempt = Date.now();
  request = (async () => {
    const res = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      signal: AbortSignal.timeout(8500),
    });
    if (!res.ok) throw Error();
    const next = await res.json();
    if (!valid(next)) throw Error();
    if (
      next.official.slot > data.official.slot ||
      next.weekly.slot > data.weekly.slot
    ) {
      data = {
        version: 1,
        official:
          next.official.slot > data.official.slot
            ? next.official
            : data.official,
        weekly: next.weekly.slot > data.weekly.slot ? next.weekly : data.weekly,
      };
      window.dispatchEvent(new Event("bitpack-reward-index"));
    }
  })()
    .catch(() => {})
    .finally(() => {
      request = null;
    });
  return request;
}
const stamp = (t) =>
  new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ") + " UTC";
const sum = (rows) => rows.reduce((total, row) => total + BigInt(row.raw), 0n);
const sol = (raw) => {
  const n = BigInt(raw);
  return (
    n / 1000000000n +
    "." +
    (n % 1000000000n).toString().padStart(9, "0") +
    " SOL"
  );
};
export function weeklyAmount(mint) {
  const project = data.weekly.projects[mint];
  return project ? sum(project.events) : null;
}
export function weeklyOrder(a, b) {
  const x = weeklyAmount(a.mint),
    y = weeklyAmount(b.mint);
  if (x === y)
    return a.name.localeCompare(b.name) || a.mint.localeCompare(b.mint);
  if (x === null) return 1;
  if (y === null) return -1;
  return x > y ? -1 : 1;
}
export function weeklyLabel(mint) {
  const n = weeklyAmount(mint);
  return n === null ? "Awaiting index" : formatWBTC(n) + " WBTC";
}
export function directionWeeklyLabel(group) {
  if (!data.weekly.time) return "Awaiting index";
  const projects = Object.values(data.weekly.projects).filter((p) => p.launch?.direction === group);
  return formatWBTC(projects.reduce((total, p) => total + sum(p.events), 0n)) + " WBTC";
}
export function weeklyAsOf() {
  return data.weekly.time ? stamp(data.weekly.time) : "Awaiting first index";
}
function list(rows, kind, format) {
  return (
    '<ul class="ledger-rows">' +
    rows
      .map(
        (r) =>
          "<li><span><b>" +
          kind(r) +
          "</b><small>" +
          esc(stamp(r.time)) +
          '</small></span><span class="ledger-value"><strong>' +
          format(r.raw) +
          "</strong>" +
          out("https://solscan.io/tx/" + r.signature, "View receipt") +
          "</span></li>",
      )
      .join("") +
    "</ul>"
  );
}
function stat(label, value) {
  return (
    "<div><small>" + label + "</small><strong>" + esc(value) + "</strong></div>"
  );
}
export function royaltyPanel() {
  const { rows, time, pending, slot } = data.official,
    paid = sum(rows);
  return (
    '<section class="panel ledger-panel" data-royalties><h2>Official creator royalties</h2><p>SOL creator fees earned by $BITPACK on pump.fun and PumpSwap.</p><div class="ledger-stats">' +
    stat("Lifetime earned", sol(paid + BigInt(pending))) +
    stat("Paid out", sol(paid)) +
    stat("Awaiting distribution", sol(pending)) +
    '</div><p class="note">Finalized through ' +
    stamp(time) +
    " · " +
    out("https://solscan.io/block/" + slot, "Block " + slot) +
    "</p>" +
    "<h3>Payout receipts</h3>" +
    list(
      rows.slice(0, 5),
      (r) =>
        r.kind === "collection" ? "Creator collection" : "Fee distribution",
      sol,
    ) +
    (rows.length > 5
      ? "<details><summary>Earlier payouts (" +
        (rows.length - 5) +
        ")</summary>" +
        list(
          rows.slice(5),
          (r) =>
            r.kind === "collection" ? "Creator collection" : "Fee distribution",
          sol,
        ) +
        "</details>"
      : "") +
    "</section>"
  );
}
export function weeklyPanel(mint) {
  const entry = data.weekly.projects[mint];
  return (
    '<section class="panel ledger-panel" data-weekly-project="' +
    esc(mint) +
    '"><h2>WBTC delivered in 7 days</h2><div class="ledger-stats">' +
    stat("Credited to the contributor’s vault", weeklyLabel(mint)) +
    '</div><p class="note">Seven days ending ' +
    weeklyAsOf() +
    ".</p>" +
    (entry?.events.length
      ? list(
          entry.events.slice(0, 5),
          () => "Vault distribution",
          (n) => formatWBTC(n) + " WBTC",
        ) +
        (entry.events.length > 5
          ? "<details><summary>All other receipts (" +
            (entry.events.length - 5) +
            ")</summary>" +
            list(
              entry.events.slice(5),
              () => "Vault distribution",
              (n) => formatWBTC(n) + " WBTC",
            ) +
            "</details>"
          : "")
      : '<p class="note">' +
        (entry
          ? "No confirmed distributions in this period."
          : "The next completed index will include this launch.") +
        "</p>") +
    "</section>"
  );
}
