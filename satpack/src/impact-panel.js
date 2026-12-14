import { formatWBTC } from "./amounts.js";
import { officialMint, projectConfigReady } from "./project-bar.js";

let firstPage, projects, running = false, unavailable = false;
let fees = new Map();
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

function paint() {
  const count = document.querySelector('[data-impact="launches"]');
  const reward = document.querySelector('[data-impact="rewards"]');
  if (!count || !reward) return;
  const eligible = projects && (projectConfigReady || !projects.length)
    ? projects.filter(r => r.mint !== officialMint) : null;
  const complete = eligible?.every(r => fees.has(r.mint));
  const amount = complete ? eligible.reduce((sum, r) => sum + fees.get(r.mint), 0n) : null;
  const status = unavailable ? "Mainnet data temporarily unavailable" : "Checking mainnet records";
  count.textContent = eligible ? eligible.length.toLocaleString("en") : "—";
  count.title = eligible && !unavailable ? "Verified community launches on BitPack" : status;
  reward.textContent = amount === null ? "—" : formatWBTC(amount).replace(/\.?0+$/, "") || "0";
  reward.title = amount === null || unavailable ? status : "Lifetime WBTC creator fees from community launches on BitPack";
  reward.classList.toggle("long-value", reward.textContent.length >= 9);
}

export function impactBoardFailed() {
  unavailable = true;
  paint();
}

export async function refreshImpact(people, page = firstPage) {
  firstPage = page;
  paint();
  if (!page || running || !document.querySelector('[data-impact="launches"]')) return;
  running = true;
  const selectedMint = officialMint;
  try {
    projects = page.next ? await collectLaunches(people, page) : page.records;
    unavailable = false;
    paint();
    if (!projectConfigReady || !projects.length) return;
    const { creatorRewards } = await import("./creator-rewards.js");
    const latest = new Map();
    for (const record of projects) {
      if (record.mint === officialMint) continue;
      latest.set(record.mint, await creatorRewards(record));
    }
    fees = latest;
  } catch {
    unavailable = true;
  } finally {
    running = false;
    paint();
    if (page !== firstPage || selectedMint !== officialMint) refreshImpact(people);
  }
}
