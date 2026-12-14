# BitPack

BitPack is a Solana launchpad for Wormhole WBTC-quoted pump.fun coins. Every launch assigns the entire creator reward share to one Bitcoin Core contributor’s or Bitcoin quantum researcher’s Pump GitHub social-fee vault. The directory links public profiles and contributions.

## Run the site

With Node.js 22 or later and Python 3, run from the repository root:

```sh
cd satpack
npm ci
npm run build
python -m http.server 8080 --directory dist
```

Open http://localhost:8080. Pages publishes the same directory when changes are pushed to main. Hash routes support direct links on GitHub Pages. The previous source snapshot under `site` supplies the shared dashboard design and fonts.

## Publish the official contract address

The header, pinned cards and official market page subscribe to the same Supabase configuration row. The browser has read access. The BitPack operator project on Vercel holds the database write credential. Publish a new address from the repository root with the signed-in operator account. Install the site's npm dependencies first.

```powershell
$env:VERCEL_ORG_ID = 'team_20h3Ty6OccdDHRHgv0vVdhuu'
$env:VERCEL_PROJECT_ID = 'prj_7PpX9RPD1H6BIkzPvrciUI7JaYgl'
vercel env run -e development -- node satpack/ops/publish-project.mjs <SOLANA_MINT>
```

Use `TBA` to clear the address, or `--x @handle` to update the X link separately. A published revision takes effect on open pages without a Pages deployment. The publisher includes a matching Dexscreener snapshot when available. New markets can show their price and volume once indexed. Use `--verification` before the address for isolated integration checks. Production clients subscribe to the `official` row. Database permissions and Realtime publication are defined in `satpack/ops/live-project.sql`.

The pinned cards on the home and launches pages show market data for the address in the header. Use `--test <SOLANA_MINT>` to label that data as a test. Publishing the formal mint without the test flag removes the test label, including when promoting the same address. Clearing the address resets each card statistic to TBA.

## Token charts

The token detail chart reads pump.fun launch metadata and trade closes through the read-only `bitpack-market-api` Vercel project in `satpack/market-api`. Deploy that directory when changing the adapter. The Pages frontend selects an interval independently for each chart and can use pool candles or confirmed Solana trades when the primary feed is unavailable.

## Wallet picker

BitPack discovers Solana mainnet wallets through Wallet Standard and supports injected browser providers. The bundled icons come from the publishers’ Chrome Web Store listings. [Phantom](https://chromewebstore.google.com/detail/phantom/bfnaelmomeimhlpmgjnjophhpkkoljpa) · [Solflare](https://chromewebstore.google.com/detail/solflare-solana-crypto-wa/bhhhlbepdkbapadjdnnojkbgioiodbic) · [Backpack](https://chromewebstore.google.com/detail/backpack/aflkmfhebedbjioipglgcbcmnbpgliof) · [OKX Wallet](https://chromewebstore.google.com/detail/okx-wallet/mcohilncbfahbmgdjkbpemcciiolgcge) · [Bitget Wallet](https://chromewebstore.google.com/detail/bitget-wallet-crypto-web3/jiidiaalihmmhddjgbnbgdfflelocpak) · [Trust Wallet](https://chromewebstore.google.com/detail/trust-wallet/egjidjbpglichdcondbcbdnbeeppgdph) ? [Zerion](https://chromewebstore.google.com/detail/zerion-wallet-crypto-defi/klghhnkeealcohjjanjjdaeeggmfmlpl)

## Protocol integration

The launch transaction creates a Token-2022 mint, starts the WBTC bonding curve, installs fee sharing, locks all 10,000 basis points to the selected GitHub user ID, and optionally converts SOL to WBTC through an Orca Whirlpool and spends the minimum WBTC output on a first buy, atomically. A zero-lamport index reference and memo identify launch receipts. The board independently verifies the mint, quote asset and locked fee split. Clients prepare lookup tables and any missing user token accounts separately when needed, display their rent and network fees, and simulate each transaction before requesting a wallet signature.

Contributors claim through Pump Rewards with GitHub. X links are public profile references. The balance displayed is the social vault’s current WBTC balance across Pump, including other projects that use the same recipient. Permissionless distribution on a coin detail page settles pending creator fees to that coin’s recipient.

Coin artwork and metadata can use wallet-signed Arweave uploads through Turbo, or an existing publicly readable metadata URI. Wallet approvals stay in the visitor’s Solana wallet. Public RPC and storage services can rate-limit requests.

Protocol references: [Pump SDK](https://www.npmjs.com/package/@pump-fun/pump-sdk), [creator fee sharing](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md), [Bitcoin Core](https://github.com/bitcoin/bitcoin).
