import { icon, logo } from "./ui.js";

const list = [
  ["home", "Home"],
  ["launches", "Launch board"],
  ["create", "Create a coin"],
  ["official", "Official token", "market"],
  ["contributors", "Contributors", "people"],
  ["vaults", "Reward vaults"],
  ["docs", "Guide", "docs"],
];

export function navigation() {
  const walletButton =
    '<button class="btn duckb wallet">' + icon("wallet") + '<span>Connect wallet</span></button>';
  const nav = ([k, label, i], mobile = false) =>
    "<a " +
    (k === "home" ? 'aria-current="page" class="on"' : "") +
    ' href="#/' +
    (k === "home" ? "" : k) +
    '">' +
    icon(i || k) +
    (mobile
      ? {
          home: "Home",
          launches: "Board",
          create: "Create",
          official: "Token",
          contributors: "People",
          vaults: "Vaults",
          docs: "Guide",
        }[k]
      : label) +
    "</a>";
  const sidebar =
    logo +
    '<div class="navgroup">Launchpad</div><nav>' +
    list
      .slice(0, 4)
      .map((x) => nav(x))
      .join("") +
    '</nav><div class="navgroup">Directory</div><nav>' +
    list
      .slice(4)
      .map((x) => nav(x))
      .join("") +
    '</nav><div class="foot">' +
    walletButton +
    '<small class="sidebar-copyright"><img src="./brands/bitcoin.svg" width="16" height="16" alt="">' +
    '<span>© ' + new Date().getFullYear() + ' BitPack · All rights reserved.</span></small></div>';
  const mobile = logo + walletButton;
  const tabs = list.map((x) => nav(x, true)).join("");
  return { sidebar, mobile, tabs };
}
