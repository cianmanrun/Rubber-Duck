import { getWallets } from "@wallet-standard/app";
import { esc, icon } from "./ui.js";

// Icons are the publishers' 128px Chrome Web Store listing images.
const catalog = [
  ["phantom", "Phantom", "https://phantom.com/download", () => window.phantom?.solana || (window.solana?.isPhantom && window.solana)],
  ["solflare", "Solflare", "https://www.solflare.com/download/", () => window.solflare],
  ["backpack", "Backpack", "https://backpack.app/download", () => window.backpack?.solana || window.backpack],
  ["okx", "OKX Wallet", "https://web3.okx.com/download", () => window.okxwallet?.solana],
  ["bitget", "Bitget Wallet", "https://web3.bitget.com/en/wallet-download", () => window.bitkeep?.solana],
  ["trust", "Trust Wallet", "https://trustwallet.com/browser-extension", () => window.trustwallet?.solana],
  ["zerion", "Zerion", "https://zerion.io/download"],
];
const keyFor = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/wallet$/, "");
const registry = getWallets();

function choices() {
  const entries = new Map(catalog.map(([id, name, url, injected]) => {
    const w = injected?.();
    const provider = w?.connect && w?.signTransaction ? w : null;
    return [id, { id, name, url, image: "./brands/wallets/" + id + ".png", provider }];
  }));
  for (const w of registry.get()) {
    const features = w.features;
    if (!w.chains.includes("solana:mainnet") || !features["standard:connect"]?.connect ||
        !features["standard:events"]?.on || !features["solana:signTransaction"]?.supportedTransactionVersions?.includes(0)) continue;
    const id = keyFor(w.name) || w.name;
    const entry = entries.get(id);
    if (entry) {
      entry.standard = w;
    } else {
      const image = /^data:image\/(png|webp|jpeg|gif|svg\+xml)(?:;[^,]*)?,/i.test(w.icon) ? w.icon : "";
      entries.set(id, { id, name: w.name, image, standard: w });
    }
  }
  return entries;
}

function brand(entry) {
  return '<span class="wallet-brand" data-wallet-brand="' + esc(entry.id) + '">' + (entry.image
    ? '<img src="' + esc(entry.image) + '" width="38" height="38" alt="">'
    : icon("wallet")) + '</span>';
}

export function mountWalletPicker(onChange) {
  const dialog = document.getElementById("walletDialog");
  const body = document.getElementById("walletBody");
  let entries, session, pending;

  function clearSession() {
    if (!session) return;
    session.cleanup();
    session = null;
    onChange(null);
  }

  function render() {
    const focusId = dialog.contains(document.activeElement) ? document.activeElement.dataset.walletId : null;
    if (session) {
      body.innerHTML = '<h2 id="wallet-title">Connected wallet</h2>' +
        '<div class="wallet-account">' + brand(session.entry) + '<div><strong>' + esc(session.entry.name) +
        '</strong><small>Solana</small></div></div><p class="walletid">' + esc(session.provider.publicKey.toString()) +
        '</p><button type="button" class="btn lineb" data-wallet-disconnect>Disconnect wallet</button>' +
        '<p class="wallet-feedback" role="status"></p>';
      return;
    }
    entries = choices();
    const rows = [...entries.values()].sort((a, b) =>
      Number(Boolean(b.standard || b.provider)) - Number(Boolean(a.standard || a.provider))
    ).map((entry) => {
      const available = entry.standard || entry.provider;
      const id = ' data-wallet-id="' + esc(entry.id) + '"';
      const open = available
        ? '<button type="button" class="wallet-choice detected"' + id + (pending ? ' disabled' : '') + '>'
        : '<a class="wallet-choice"' + id + ' href="' + esc(entry.url) + '" target="_blank" rel="noopener noreferrer">';
      const state = pending?.id === entry.id ? "Connecting…" : available ? "Detected" : "Get wallet";
      return open + brand(entry) + '<span class="wallet-choice-text"><strong>' + esc(entry.name) +
        '</strong><small>' + state + '</small></span>' + (available ? '</button>' : '</a>');
    });
    body.innerHTML = '<h2 id="wallet-title">Connect a wallet</h2>' +
      '<p class="wallet-intro">Choose a Solana wallet to use with BitPack.</p>' +
      '<div class="wallet-grid">' + rows.join("") + '</div>' +
      '<p class="wallet-feedback" role="status"></p>';
    if (focusId) [...body.querySelectorAll("[data-wallet-id]")].find(el => el.dataset.walletId === focusId)?.focus();
    if (pending) feedback("Confirm the connection in " + pending.name + ".");
  }

  function feedback(message) {
    const status = body.querySelector(".wallet-feedback");
    if (status) status.textContent = message;
  }

  async function connect(entry) {
    if (pending || session) return;
    const attempt = { id: entry.id, name: entry.name, dismissed: false };
    pending = attempt;
    render();
    let provider;
    try {
      if (entry.standard) {
        const { StandardWalletAdapter } = await import("@solana/wallet-standard-wallet-adapter-base");
        if (attempt.dismissed) return;
        provider = new StandardWalletAdapter({ wallet: entry.standard });
      } else {
        provider = entry.provider;
      }
      await provider.connect();
      if (attempt.dismissed) return;
      if (!provider.publicKey || typeof provider.signTransaction !== "function" ||
          (entry.standard && !entry.standard.accounts[0]?.chains.includes("solana:mainnet")))
        throw Error("Choose a Solana account that supports transaction signing.");
      const changed = () => {
        if (!provider.publicKey || !provider.signTransaction ||
            (entry.standard && !entry.standard.accounts[0]?.chains.includes("solana:mainnet"))) {
          disconnected();
          return;
        }
        onChange(provider);
        if (dialog.open) render();
      };
      const disconnected = () => {
        clearSession();
        if (dialog.open) render();
      };
      const accountEvent = entry.standard ? "connect" : "accountChanged";
      provider.on?.(accountEvent, changed);
      provider.on?.("disconnect", disconnected);
      session = { entry, provider, cleanup() {
        const off = provider.off || provider.removeListener;
        off?.call(provider, accountEvent, changed);
        off?.call(provider, "disconnect", disconnected);
        if (entry.standard) provider.destroy();
      }};
      onChange(provider);
      dialog.close();
    } catch (error) {
      if (dialog.open && !attempt.dismissed) {
        pending = null;
        render();
        const original = error?.error || error;
        feedback(original?.code === 4001 || /reject|denied|cancell?ed/i.test(original?.message || "")
          ? "Connection declined. You can choose a wallet again."
          : error?.message || "Connection failed. Open your wallet and try again.");
        [...body.querySelectorAll("button[data-wallet-id]")].find(el => el.dataset.walletId === entry.id)?.focus();
      }
    } finally {
      if (entry.standard && provider && session?.provider !== provider) provider.destroy();
      pending = null;
      if (attempt.dismissed && dialog.open) render();
    }
  }

  body.addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-wallet-id")) {
      const entry = entries.get(button.dataset.walletId);
      if (entry) await connect(entry);
    } else if (button.hasAttribute("data-wallet-disconnect") && session) {
      const active = session;
      button.disabled = true;
      try {
        await active.provider.disconnect?.();
      } catch (error) {
        if (session === active) {
          button.disabled = false;
          feedback(error?.message || "Disconnect in your wallet and try again.");
          return;
        }
      }
      if (session === active) clearSession();
      dialog.close();
    }
  });
  function refresh() {
    if (dialog.open && !session && !pending) render();
  }
  registry.on("register", refresh);
  registry.on("unregister", (...wallets) => {
    if (session && wallets.includes(session.entry.standard)) clearSession();
    refresh();
  });
  dialog.addEventListener("close", () => { if (!dialog.open && pending) pending.dismissed = true; });
  return () => {
    render();
    if (!dialog.open) dialog.showModal();
    if (!session && [...entries.values()].some(entry => entry.standard))
      import("@solana/wallet-standard-wallet-adapter-base").catch(() => {});
  };
}
