import bs58 from "bs58";
import { esc, icon, socialLink } from "./ui.js";

const officialConfig =
  "https://raw.githubusercontent.com/cianmanrun/Rubber-Duck/main/satpack/public/project.json";
const interval = 5000;

function validMint(mint) {
  return (
    typeof mint === "string" &&
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) &&
    bs58.decode(mint).length === 32
  );
}

export function mountProjectBar(bar, toast) {
  let currentMint = null,
    currentHandle = null,
    loading = false;

  function draw() {
    const label = '<span class="label">CA</span>';
    const box = currentMint
      ? '<button type="button" class="contract-box" title="' +
        esc(currentMint) +
        '" aria-label="Copy SatPack contract address: ' +
        esc(currentMint) +
        '">' +
        label +
        '<span class="contract-full">' +
        esc(currentMint) +
        '</span><span class="contract-compact">' +
        esc(currentMint.slice(0, 4) + "…" + currentMint.slice(-4)) +
        "</span>" +
        icon("copy") +
        "</button>"
      : '<span class="contract-box" aria-label="Contract address to be announced">' +
        label +
        "<span>TBA</span></span>";
    bar.innerHTML =
      box +
      socialLink(
        "x",
        currentHandle ? "https://x.com/" + currentHandle : "",
        currentHandle
          ? "SatPack on X (@" + currentHandle + ")"
          : "SatPack on X · coming soon",
      );
  }
  draw();
  bar.addEventListener("click", async (event) => {
    if (!event.target.closest("button.contract-box") || !currentMint) return;
    const address = currentMint;
    try {
      await navigator.clipboard.writeText(address);
      toast("Contract address copied.");
    } catch {
      window.prompt("Copy the SatPack contract address:", address);
    }
  });
  async function refresh() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const url = new URL(officialConfig);
      url.searchParams.set("v", Math.floor(Date.now() / interval));
      const response = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        signal: AbortSignal.timeout(6500),
      });
      if (!response.ok) return;
      const { mint, xHandle } = await response.json();
      if (mint !== null && !validMint(mint)) return;
      if (
        xHandle !== null &&
        !(typeof xHandle === "string" && /^[A-Za-z0-9_]{1,15}$/.test(xHandle))
      )
        return;
      if (mint !== currentMint || xHandle !== currentHandle) {
        currentMint = mint;
        currentHandle = xHandle;
        draw();
      }
    } catch {
      // Keep the last valid settings when the public config is unavailable.
    } finally {
      loading = false;
    }
  }
  refresh();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  setInterval(refresh, interval);
}
