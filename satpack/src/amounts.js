export const CREATOR_FEE_BPS = 100;
export const creatorFeePercent = (bps) => (bps / 100).toString() + "%";

export function formatWBTC(raw) {
  const n = BigInt(raw);
  return (
    (n / 100000000n).toString() +
    "." +
    (n % 100000000n).toString().padStart(8, "0")
  );
}
