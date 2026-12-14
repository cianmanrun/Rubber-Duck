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
