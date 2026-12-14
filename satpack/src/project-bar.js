import bs58 from "bs58";
import { esc, icon, socialLink } from "./ui.js";
import { watchProject } from "./live-config.js";

function validMint(mint) {
  return (
    typeof mint === "string" &&
    /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) &&
    bs58.decode(mint).length === 32
  );
}

export let officialMint = null;
export let mintPublished = false;
export let officialMarket = null;
export let projectConfigReady = false;

export function projectLinks(mint, handle) {
  const label = '<span class="label">CA</span>';
  const box = mint
    ? '<button type="button" class="contract-box" title="' +
      esc(mint) +
      '" aria-label="Copy BitPack contract address: ' +
      esc(mint) +
      '">' +
      label +
      '<span class="contract-full">' +
      esc(mint) +
      '</span><span class="contract-compact">' +
      esc(mint.slice(0, 4) + "…" + mint.slice(-4)) +
      "</span>" +
      icon("copy") +
      "</button>"
    : '<span class="contract-box" aria-label="Contract address to be announced">' +
      label +
      "<span>TBA</span></span>";
  return box +
    socialLink(
      "x",
      handle ? "https://x.com/" + handle : "",
      handle
        ? "BitPack on X (@" + handle + ")"
        : "BitPack on X · coming soon",
    );
}

export function mountProjectBar(bar, toast) {
  let currentHandle = null;

  bar.addEventListener("click", async (event) => {
    if (!event.target.closest("button.contract-box") || !officialMint) return;
    const address = officialMint;
    try {
      await navigator.clipboard.writeText(address);
      toast("Contract address copied.");
    } catch {
      window.prompt("Copy the BitPack contract address:", address);
    }
  });
  watchProject(({ mint, x_handle: handle, market, mint_published }) => {
    if (mint !== null && !validMint(mint)) return false;
    if (handle !== null && !(typeof handle === "string" && /^[A-Za-z0-9_]{1,15}$/.test(handle))) return false;
    if (market && (!mint || market.baseToken?.address !== mint)) return false;
    const published = Boolean(mint) && mint_published === true;
    const cardsChanged = !projectConfigReady || mint !== officialMint || published !== mintPublished ||
      JSON.stringify(market) !== JSON.stringify(officialMarket);
    if (mint !== officialMint || handle !== currentHandle)
      bar.innerHTML = projectLinks(mint, handle);
    officialMint = mint;
    mintPublished = published;
    officialMarket = market;
    currentHandle = handle;
    projectConfigReady = true;
    if (cardsChanged) window.dispatchEvent(new Event("bitpack-mint-changed"));
    return true;
  });
}
