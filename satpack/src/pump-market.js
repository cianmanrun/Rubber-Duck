const endpoint = "https://bitpack-market-api.vercel.app/api/market";
export async function pumpData(mint, interval) {
  const query = new URLSearchParams({ mint });
  if (interval) query.set("interval", interval);
  const response = await fetch(endpoint + "?" + query, {
    credentials: "omit", signal: AbortSignal.timeout(7200),
  });
  if (!response.ok) return null;
  const result = await response.json();
  return result.mint === mint && (!interval || result.interval === interval) ? result : null;
}

const launches = new Map();
export const cachedLaunchInfo = mint => launches.get(mint)?.value;
export const needsLaunchInfo = mint => Date.now() >= (launches.get(mint)?.until ?? 0);
export function fetchLaunchInfo(mint) {
  const previous = launches.get(mint);
  if (previous && Date.now() < previous.until) return previous.promise;
  const entry = { until: Infinity, value: previous?.value };
  entry.promise = pumpData(mint).catch(() => null).then(async info => {
    if (typeof info?.complete !== "boolean" || !info.quoteMint) {
      const state = await import("./protocol.js").then(api => api.pumpLaunchState(mint)).catch(() => null);
      if (state) info = { ...info, ...state };
    }
    if (info) {
      entry.value = { ...entry.value, ...info };
      if (previous?.value?.complete === true || typeof info.complete !== "boolean")
        entry.value.complete = previous?.value?.complete;
      entry.value.quoteMint = info.quoteMint || previous?.value?.quoteMint;
    }
    entry.until = Date.now() + (info?.complete === true ? 60000 : 15000);
    return entry.value;
  });
  launches.set(mint, entry);
  return entry.promise;
}
