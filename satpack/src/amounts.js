export function formatWBTC(raw) {
  const n = BigInt(raw);
  return (
    (n / 100000000n).toString() +
    "." +
    (n % 100000000n).toString().padStart(8, "0")
  );
}
