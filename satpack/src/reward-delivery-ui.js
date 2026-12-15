import { esc, out, rows } from "./ui.js";
import { formatWBTC } from "./amounts.js";

export function payoutPanel(p) {
  return (
    '<section class="panel payout"><h2>Receive rewards</h2><p>Pump verifies the GitHub account ' +
    "<b>@" +
    esc(p.login) +
    "</b> and sends claimed WBTC to the Solana wallet you choose.</p>" +
    '<div class="payout-options" aria-label="Reward delivery"><button type="button" data-method="wbtc" aria-pressed="true">WBTC on Solana</button>' +
    '<button type="button" data-method="btc" aria-pressed="false">Native BTC</button></div>' +
    "<div data-keep><p>Keep WBTC in your receiving wallet after claiming.</p>" +
    out("https://pump.fun/rewards", "Claim WBTC on Pump") +
    "</div>" +
    "<div data-convert hidden><h3>Native BTC delivery · Beta</h3><p>First claim WBTC through Pump. Then connect the wallet that received it to exchange eligible WBTC for bitcoin.</p>" +
    out("https://pump.fun/rewards", "Open Pump Rewards") +
    '<form class="payout-form"><label>Amount in WBTC<input name="amount" inputmode="decimal" required placeholder="0.00000000"></label>' +
    '<label>Bitcoin mainnet address<input name="recipient" required spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Your Bitcoin receiving address"></label>' +
    '<label>Pump claim transaction<input name="claim" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Solana signature · required to convert"></label>' +
    '<button type="submit" class="btn duckb" data-quote>Connect receiving wallet</button></form>' +
    '<div data-quote-result></div><p role="status" data-payout-message></p>' +
    "<div data-receipts></div></div></section>"
  );
}
const storageKey = "bitpack.native-btc.receipts.v1";
function records() {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
  if (!Array.isArray(saved))
    throw Error("Your local transfer history could not be read.");
  return saved;
}
const number = (s) => BigInt(s).toLocaleString("en-US");
const sat = (s) => number(s) + " sats";
const solText = (s) => formatUnits(s, 9) + " SOL";
function formatUnits(s, decimals) {
  const n = BigInt(s),
    unit = 10n ** BigInt(decimals);
  const fraction = (n % unit)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  return (n / unit).toString() + (fraction ? "." + fraction : "");
}
function feeText(f) {
  if (
    !/^\d+$/.test(f.amount) ||
    !Number.isInteger(f.token?.decimals) ||
    f.token.decimals > 30 ||
    f.token.decimals < 0
  )
    throw Error("Fee information is incomplete. Request a fresh quote.");
  return esc(formatUnits(f.amount, f.token.decimals) + " " + f.token.symbol);
}
export function mountPayout(root, person, getWallet, connect, signal) {
  if (!root) return;
  const el = (s) => root.querySelector(s),
    form = el("form"),
    result = el("[data-quote-result]"),
    msg = el("[data-payout-message]"),
    button = el("[data-quote]"),
    history = el("[data-receipts]");
  let version = 0,
    reviewed = null,
    busy = false;
  const sender = () => getWallet()?.publicKey?.toString() || "";
  const text = (t) => {
    msg.textContent = t;
  };
  const invalidate = () => {
    version++;
    reviewed = null;
    result.replaceChildren();
    text("");
    button.textContent = sender()
      ? "Get BTC quote"
      : "Connect receiving wallet";
  };
  const receiptLink = (sig, title) =>
    out("https://solscan.io/tx/" + sig, title);
  function historyView() {
    const list = records().filter(
      (r) => r.id === person.id && r.sender === sender(),
    );
    history.innerHTML = list.length
      ? "<h3>Your deliveries on this browser</h3>" +
        list
          .slice()
          .reverse()
          .map(
            (r) =>
              '<article class="payout-receipt"><b>' +
              esc(formatWBTC(r.raw)) +
              " WBTC</b><p>Quoted minimum: " +
              sat(r.minimum) +
              '</p><p class="code">' +
              esc(r.recipient) +
              "</p>" +
              '<div class="actions">' +
              receiptLink(r.claim, "Pump claim") +
              receiptLink(r.sig, "Solana transfer") +
              out("https://scan.li.fi/tx/" + r.sig, "Cross-chain receipt") +
              '</div><p data-state-for="' +
              esc(r.sig) +
              '">Checking delivery…</p></article>',
          )
          .join("")
      : "";
  }
  let checking = false;
  async function track() {
    if (
      checking ||
      signal.aborted ||
      el("[data-convert]").hidden ||
      document.hidden
    )
      return;
    checking = true;
    try {
      const { deliveryStatus } = await import("./btc-delivery.js");
      for (const r of records()
        .filter((r) => r.id === person.id && r.sender === sender())
        .reverse()) {
        if (signal.aborted) return;
        const node = el('[data-state-for="' + CSS.escape(r.sig) + '"]');
        if (!node || node.dataset.final) continue;
        try {
          const state = await deliveryStatus(r);
          node.textContent = state.label;
          if (state.released && !r.released && navigator.locks)
            await navigator.locks.request("bitpack-btc-delivery", () => {
              const all = records(),
                old = all.find((x) => x.sig === r.sig);
              if (old) {
                old.released = true;
                localStorage.setItem(storageKey, JSON.stringify(all));
              }
            });
          if (state.hash)
            node.insertAdjacentHTML(
              "beforeend",
              " " +
                out(
                  "https://mempool.space/tx/" + state.hash,
                  "Bitcoin transaction",
                ),
            );
        } catch {
          node.textContent =
            "Delivery status unavailable. You can check the linked receipts.";
        }
      }
    } finally {
      checking = false;
    }
  }
  function sync() {
    invalidate();
    try {
      historyView();
      track();
    } catch {
      text("Enable browser storage to track signed transfers on this device.");
    }
  }
  root.querySelectorAll("[data-method]").forEach(
    (b) =>
      (b.onclick = () => {
        const native = b.dataset.method === "btc";
        el("[data-convert]").hidden = !native;
        el("[data-keep]").hidden = native;
        for (const opt of root.querySelectorAll("[data-method]"))
          opt.setAttribute("aria-pressed", String(b === opt));
        sync();
      }),
  );
  window.addEventListener("bitpack-wallet", sync, { signal });
  window.addEventListener(
    "storage",
    (e) => {
      if (e.key === storageKey) sync();
    },
    { signal },
  );
  const timer = setInterval(track, 30000);
  signal.addEventListener(
    "abort",
    () => {
      clearInterval(timer);
      version++;
    },
    { once: true },
  );
  form.addEventListener("input", invalidate);
  button.addEventListener("click", (e) => {
    if (!sender()) {
      e.preventDefault();
      connect();
    }
  });
  const remaining = (claimed, claim, owner) =>
    records()
      .filter((r) => !r.released && r.claim === claim && r.sender === owner)
      .reduce((n, r) => n - BigInt(r.raw), claimed);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!sender()) {
      connect();
      return;
    }
    if (busy) return;
    invalidate();
    const revision = version,
      owner = sender(),
      claim = form.elements.claim.value.trim();
    const current = () =>
      !signal.aborted && revision === version && owner === sender();
    button.disabled = true;
    text("Requesting a WBTC to native BTC quote…");
    try {
      const api = await import("./btc-delivery.js");
      const raw = api.inputAmount(form.elements.amount.value.trim()),
        recipient = api.bitcoinAddress(form.elements.recipient.value);
      if (claim && !api.validSignature(claim))
        throw Error("Enter the Solana signature from your Pump WBTC claim.");
      const q = await api.getQuote(owner, recipient, raw);
      if (!current()) return;
      result.innerHTML =
        "<h3>Delivery quote</h3>" +
        rows([
          ["Route", "LI.FI via Relay · Solana to Bitcoin"],
          ["Sending", esc(formatWBTC(raw)) + " WBTC"],
          [
            "Bitcoin address",
            '<span class="code">' + esc(recipient) + "</span>",
          ],
          ["Estimated delivery", sat(q.expected)],
          ["Minimum delivery", sat(q.minimum)],
          ...q.fees.map((f) => [
            esc(f.name) + (f.included ? " (included)" : ""),
            feeText(f),
          ]),
          ...q.gas.map((f) => ["Estimated source gas", feeText(f)]),
        ]) +
        '<p class="note">Provider fees marked included are reflected in the estimated delivery. A route refund may be issued in a different asset on Solana. Keep your source transaction signature.</p>';
      if (!claim) {
        text(
          "Add your finalized Pump claim signature and request a fresh quote to continue.",
        );
        return;
      }
      text("Checking the claim and simulating the wallet debit…");
      const claimed = await api.verifyClaim(claim, person.id, owner);
      if (remaining(claimed, claim, owner) < BigInt(raw))
        throw Error(
          "This amount exceeds the verified claim remaining in this browser’s delivery history.",
        );
      const { read } = await import("./protocol.js");
      const { c, maxSol } = await read(async (c) => ({
        c,
        maxSol: await api.inspectSpend(c, q),
      }));
      if (!current()) return;
      if (Date.now() >= q.expires)
        throw Error("The quote expired during review. Get a new quote.");
      q.maxSol = maxSol;
      reviewed = { c, q, claim, claimed, revision };
      result.insertAdjacentHTML(
        "beforeend",
        rows([
          [
            "Simulated SOL debit, including gas and account setup",
            solText(maxSol),
          ],
        ]) +
          '<button class="btn duckb" type="button" data-sign>Approve in Solana wallet</button>',
      );
      text(
        "Check the Bitcoin address and minimum delivery before approving. The recipient address cannot be changed after sending.",
      );
    } catch (err) {
      if (current()) text(err.message || "Quote unavailable.");
    } finally {
      button.disabled = false;
    }
  };
  result.onclick = async (e) => {
    if (!e.target.closest("[data-sign]") || !reviewed || busy) return;
    if (!navigator.locks) {
      text(
        "This browser cannot coordinate payment approvals. Open this vault in a current browser.",
      );
      return;
    }
    const { c, q, claim, claimed, revision } = reviewed;
    const current = () =>
      !signal.aborted && revision === version && sender() === q.sender;
    busy = true;
    button.disabled = true;
    e.target.disabled = true;
    let saved = false;
    try {
      await navigator.locks.request(
        "bitpack-btc-delivery",
        { ifAvailable: true },
        async (lock) => {
          if (!lock || !current())
            throw Error("Another approval is active or the wallet changed.");
          if (
            Date.now() >= q.expires ||
            remaining(claimed, claim, q.sender) < BigInt(q.raw)
          )
            throw Error("This review is no longer valid. Get a new quote.");
          const api = await import("./btc-delivery.js");
          text("Review the transfer in your wallet.");
          await api.signDelivery(
            c,
            q,
            getWallet(),
            current,
            (sig, height, slot) => {
              const list = records();
              list.push({
                id: person.id,
                sender: q.sender,
                recipient: q.recipient,
                raw: q.raw,
                minimum: q.minimum,
                claim,
                sig,
                quote: q.id,
                expected: q.expected,
                time: Date.now(),
                height,
                slot,
                blockhash: q.tx.message.recentBlockhash,
              });
              localStorage.setItem(storageKey, JSON.stringify(list));
              saved = true;
            },
          );
        },
      );
      text("Submitted on Solana. Follow both settlement records below.");
    } catch (err) {
      text(
        saved
          ? "Submission outcome is pending. Follow the saved receipt before attempting another transfer."
          : err.message || "Approval stopped.",
      );
    } finally {
      reviewed = null;
      busy = false;
      button.disabled = false;
      result.querySelector("[data-sign]")?.remove();
      if (saved && !signal.aborted) {
        historyView();
        track();
      }
    }
  };
  invalidate();
}
