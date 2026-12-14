import { formatWBTC } from "./amounts.js";
import { officialMint, projectConfigReady } from "./project-bar.js";
import snapshot from "./launch-snapshot.json";

let firstPage, projects = snapshot.asOf ? snapshot.records : null, running = false, unavailable = false;
const fees = new Map(snapshot.records.map(r => [r.mint, BigInt(r.earned)]));
let updatedAt = snapshot.asOf;
const olderPages = new Map();

export async function collectLaunches(people, page) {
  const records = new Map();
  let batch = page;
  for (;;) {
    for (const record of batch.records)
      if (!records.has(record.mint)) records.set(record.mint, record);
    const cursor = batch.next;
    if (!cursor) return [...records.values()];
    if (!olderPages.has(cursor)) {
      const { board } = await import("./protocol.js");
      olderPages.set(cursor, await board(people, cursor));
    }
    batch = olderPages.get(cursor);
  }
}

function eligibleProjects() {
  return projectConfigReady ? projects?.filter(r => r.mint !== officialMint)
    : Object.hasOwn(snapshot, "officialMint") ? snapshot.records.filter(r => r.mint !== snapshot.officialMint) : null;
}

function rewardTotal(eligible) {
  const known = eligible?.filter(r => fees.has(r.mint));
  const partial = Boolean(known && known.length < eligible.length);
  const amount = known && (known.length || !eligible.length) ? known.reduce((sum, r) => sum + fees.get(r.mint), 0n) : null;
  const value = amount === null ? null : formatWBTC(amount).replace(/\.?0+$/, "") || "0";
  return { text: value === null ? null : (partial ? "≥ " : "") + value, partial, known };
}

export function recipientEarnedText(id, eligible = eligibleProjects()) {
  const { text } = rewardTotal(eligible?.filter(r => String(r.id) === String(id)));
  return text === null ? (unavailable ? "History unavailable" : "Checking…") : text + " WBTC";
}

function paint() {
  const eligible = eligibleProjects();
  for (const node of document.querySelectorAll("[data-recipient-earned]")) {
    const value = recipientEarnedText(node.dataset.recipientEarned, eligible);
    if (node.textContent !== value) node.textContent = value;
  }
  const count = document.querySelector('[data-impact="launches"]');
  const reward = document.querySelector('[data-impact="rewards"]');
  if (!count || !reward) return;
  const { text, partial, known } = rewardTotal(eligible);
  const status = unavailable ? "Mainnet data temporarily unavailable" : "Checking mainnet records";
  count.textContent = eligible ? eligible.length.toLocaleString("en") : "—";
  count.title = eligible && !unavailable ? "Verified community launches on BitPack" : status;
  reward.textContent = text ?? "—";
  reward.title = text === null ? status : "Verified lifetime WBTC creator fees" +
    (updatedAt ? " · " + new Date(updatedAt).toLocaleString() : "") +
    (partial ? " · " + known.length + " of " + eligible.length + " launches verified" : "") +
    (unavailable ? " · Refresh pending" : "");
  reward.classList.toggle("long-value", reward.textContent.length >= 9);
}

export function impactBoardFailed() {
  unavailable = true;
  paint();
}

export async function refreshImpact(people, page = firstPage) {
  firstPage = page;
  paint();
  if (!page || running || !document.querySelector('[data-impact="launches"], [data-recipient-earned]')) return;
  running = true;
  const selectedMint = officialMint;
  try {
    projects = page.next ? await collectLaunches(people, page) : page.records;
    unavailable = false;
    paint();
    if (!projectConfigReady || !projects.length) return;
    const { creatorRewards } = await import("./creator-rewards.js");
    const pending = projects.filter(record => record.mint !== officialMint);
    for (let i = 0; i < pending.length; i += 2) {
      const outcomes = await Promise.allSettled(pending.slice(i, i + 2).map(async record => {
        fees.set(record.mint, await creatorRewards(record));
      }));
      if (outcomes.some(r => r.status === "rejected")) unavailable = true;
      paint();
    }
    if (!unavailable) updatedAt = new Date().toISOString();
  } catch {
    unavailable = true;
  } finally {
    running = false;
    paint();
    if (page !== firstPage || selectedMint !== officialMint) refreshImpact(people);
  }
}
