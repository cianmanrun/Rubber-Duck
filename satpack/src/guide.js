import { heading, icon, out, section } from "./ui.js";
import { CREATOR_FEE_BPS, creatorFeePercent } from "./amounts.js";

export const steps =
  '<div class="steps">' +
  [
    [
      "create",
      "Create a coin",
      "Add the name, ticker and artwork. Choose a Bitcoin Core contributor or a post-quantum researcher working on Bitcoin, Solana or Ethereum.",
    ],
    [
      "market",
      "Trade against WBTC",
      "The coin launches on the pump.fun bonding curve with WBTC as its quote asset.",
    ],
    [
      "vaults",
      "Fund a contributor",
      "100% of the creator share is assigned to the selected contributor’s GitHub reward vault.",
    ],
  ]
    .map(
      ([i, t, b]) =>
        '<article class="stepcard"><span class="tileicon">' +
        icon(i) +
        "</span><h3>" +
        t +
        "</h3><p>" +
        b +
        "</p></article>",
    )
    .join("") +
  "</div>";

export const faq = (q, a, open = false) =>
  '<details class="faq-item"' +
  (open ? " open" : "") +
  "><summary>" +
  q +
  "</summary><p>" +
  a +
  "</p></details>";
export function guide() {
  return (
    heading(
      "BitPack guide",
      "How BitPack works.",
      "From a coin’s first block to the contributor’s reward vault.",
    ) +
    section("The launch path", "", steps) +
    '<div class="docs"><section class="panel"><h2>Launching and trading</h2>' +
    faq(
      "What do I need to launch?",
      "A Solana wallet, SOL for account rent and network fees, artwork and a contributor. Enter an optional first buy in SOL. The launch transaction converts that SOL to Wormhole WBTC. Review the mint, recipient and budget before signing.",
      true,
    ) +
    faq(
      "Where does my coin launch?",
      "The site constructs pump.fun mainnet instructions. Creation starts on a WBTC bonding curve. A graduated coin can migrate to a PumpSwap market. Open a confirmed launch to inspect its receipt or trade on pump.fun.",
    ) +
    faq(
      "Which fees go to the contributor?",
      "New BitPack coins charge a " + creatorFeePercent(CREATOR_FEE_BPS) + " creator fee on buys and sells, both on the bonding curve and in the official PumpSwap pool after graduation. The selected contributor’s GitHub vault receives the entire creator fee in WBTC. Pump protocol and liquidity-provider fees are additional.",
    ) +
    faq(
      "What is the optional first buy?",
      "Enter the SOL you want to spend. An Orca swap converts it to WBTC inside the launch transaction. The minimum WBTC output funds your first buy after the fee split locks. Extra WBTC stays in your wallet. The trade reverts if the 0.5% slippage limit is breached. Enter zero to skip the swap and first buy.",
    ) +
    faq(
      "Why might my wallet show a setup transaction?",
      "Your wallet may first create a reusable address lookup table and the token accounts needed for a SOL first buy. You review their fees and rent before signing. The launch transaction creates the coin, locks the split and executes your optional first buy together. Wallet rejection or a failed simulation leaves that launch unsubmitted.",
    ) +
    '</section><section class="panel"><h2>Contributors and vaults</h2>' +
    faq(
      "How do I claim WBTC?",
      "Open your vault, follow the link to Pump Rewards, sign in and link your GitHub account. Pump verifies the identity and authorizes the payout. X links on BitPack help visitors find public profiles.",
      true,
    ) +
    faq(
      "How can I receive native BTC?",
      "Claim WBTC in Pump Rewards first. On your BitPack vault page, choose Native BTC and connect the Solana wallet that received your claim. Enter your Bitcoin mainnet address and WBTC amount to see a LI.FI quote via Relay. Add the Pump claim signature to verify eligibility and simulate spending. Review the fees and minimum sats before approving in your own wallet. Your wallet needs SOL for network fees and any account setup. An unavailable route or an amount below the provider minimum cannot be submitted.",
    ) +
    faq(
      "Where can I track Bitcoin delivery?",
      "The vault keeps approved transfer references in this browser for the connected wallet. Save the Solana signature to follow the transfer on LI.FI Scan from another device. Bitcoin delivery is confirmed when the linked Bitcoin transaction includes the intended address and sufficient sats in a mined block. Refunds follow the provider's route and may use a different asset. A pending status can take time to update.",
    ) +
    faq(
      "Is the vault a Bitcoin address?",
      "Settlement uses Wormhole-wrapped WBTC on Solana. Pending fees stay in project accounts until distribution sends them to the contributor’s WBTC vault. Pump derives the vault owner from the contributor’s GitHub identity. A green check records a confirmed WBTC payout from this shared vault, including rewards from other Pump projects.",
    ) +
    faq(
      "How does this support quantum research?",
      "BitPack aims to support the people who can help Bitcoin adapt to long-term risks, including quantum computing. Contributors retain discretion over claimed rewards. The directory links code, published research and public identity sources. The directory also covers Solana and Ethereum signature proposals, implementations and benchmarks. Each profile links the credited work and identifies its stage. A listing records authorship and implies no endorsement. People listed in multiple directions share one reward vault based on their GitHub numeric ID. Each new launch records its chosen direction for weekly reward totals.",
    ) +
    faq(
      "How are board entries verified?",
      "BitPack checks the confirmed creation receipt, the WBTC bonding curve and a locked allocation of all creator rewards to the listed GitHub vault. Failed or unrelated launches do not qualify.",
    ) +
    "</section></div>" +
    section(
      "Source material",
      "",
      '<div class="guide-sources">' +
        out("https://bitcoincore.org/en/about/", "Bitcoin Core") +
        out("https://github.com/solana-foundation/solana-improvement-documents/pull/759", "Solana typed transaction signers") +
        out("https://eips.ethereum.org/EIPS/eip-8450", "Ethereum post-quantum key registry") +
        out(
          "https://github.com/pump-fun/pump-public-docs",
          "Pump program documentation",
        ) +
        out(
          "https://github.com/bitcoin/bips",
          "Bitcoin Improvement Proposals",
        ) +
        out(
          "https://solscan.io/token/3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
          "WBTC quote mint",
        ) +
        "</div>",
    )
  );
}
