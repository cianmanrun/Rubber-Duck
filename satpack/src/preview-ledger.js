import previews from "./market-preview.json";
import { formatWBTC } from "./amounts.js";
import { previewArt } from "./market.js";
import { avatar, esc } from "./ui.js";

export const rewardAmount = (units) => formatWBTC(units) + " WBTC";
export const previewsFor = (id) => previews.filter((coin) => coin.id === id);
const total = (credits) =>
  credits.reduce((sum, coin) => sum + BigInt(coin.previewRewardUnits), 0n);

export function vaultDirectoryRow(person, href, balance) {
  const credits = previewsFor(person.id);
  return (
    '<a class="vaultrow" href="' +
    href +
    '"><div class="vault-owner">' +
    avatar(person) +
    "<span><b>" +
    esc(person.name) +
    "</b><small>@" +
    esc(person.login) +
    "</small></span></div>" +
    '<span class="vault-figure"><small>Onchain balance</small><b>' +
    esc(balance) +
    "</b></span>" +
    '<span class="vault-figure vault-preview-figure"><small>Simulated rewards</small><b>' +
    (credits.length ? rewardAmount(total(credits)) : "—") +
    "</b></span></a>"
  );
}

export function previewLedger(person) {
  const credits = previewsFor(person.id);
  if (!credits.length) return "";
  return (
    '<section class="panel preview-ledger"><h2>Simulated vault rewards</h2><div class="ledger-total"><span>Preview total</span><b>' +
    rewardAmount(total(credits)) +
    "</b></div><ul>" +
    credits
      .map(
        (coin) =>
          '<li><a href="#/preview/' +
          esc(coin.slug) +
          '"><img src="' +
          esc(previewArt(coin)) +
          '" width="32" height="32" alt=""><span>' +
          esc(coin.name) +
          "<small>$" +
          esc(coin.symbol) +
          "</small></span><b>" +
          rewardAmount(coin.previewRewardUnits) +
          "</b></a></li>",
      )
      .join("") +
    '</ul><p class="note">These examples show how each project credits this vault. Only onchain rewards can be claimed.</p></section>'
  );
}
