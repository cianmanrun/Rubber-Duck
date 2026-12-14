import { origin, publicKey } from "./live-config.js";
export const statusEndpoint = origin + "/rest/v1";
export const publicHeaders = { apikey: publicKey };
export async function readDistributionStatus() {
  const response = await fetch(statusEndpoint + "/bitpack_distribution_status?select=checked,projects&id=eq.true", {
    headers: publicHeaders, credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw Error("Distribution status unavailable");
  return (await response.json())[0] || null;
}
export function monitorMessage(row, mint, now = Date.now()) {
  const checked = Date.parse(row?.checked);
  const state = row?.projects?.[mint];
  if (!Number.isFinite(checked)) return "Monitor status unavailable.";
  if (now - checked > 120000) return "Monitor update delayed. Refresh to check again.";
  if (!state) return "Waiting for the monitor to index this coin.";
  switch (state.state) {
    case "idle": return "No fees waiting at the last monitor check.";
    case "pending": return "WBTC detected. The monitor will attempt distribution.";
    case "sent": return "Distribution prepared. Waiting for onchain confirmation.";
    case "retry": return (state.reason === "credit" ? "Simulation found no new WBTC credit." : state.reason === "expired" ? "The previous transaction failed or expired." : "The last distribution attempt did not complete.") + " The monitor will recheck pending fees.";
    default: return "Monitor status unavailable.";
  }
}
