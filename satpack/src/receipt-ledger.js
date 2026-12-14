import seed from "./ledger-seed.json" with { type: "json" };
import { official, ledgerRows } from "./ledger-receipts.js";
import { quoteAccount, vault, read } from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";
import { projectEarnedText } from "./impact-panel.js";
import { esc, out } from "./ui.js";
import { formatWBTC } from "./amounts.js";
import { watchOfficialBurns } from "./live-burns.js";

const indexURL =
  "https://raw.githubusercontent.com/cianmanrun/Rubber-Duck/ledger-data/burns.json";
const rowKey = (r) => [r.signature, r.kind, r.mint].join("/");
function tokenUnits(raw) {
  const n = BigInt(raw);
  const fraction = (n % 1000000n)
    .toString()
    .padStart(6, "0")
    .replace(/0+$/, "");
  return (
    (n / 1000000n).toLocaleString("en-US") + (fraction ? "." + fraction : "")
  );
}
function date(time) {
  return time
    ? new Date(time * 1000).toISOString().slice(0, 19).replace("T", " ") +
        " UTC"
    : "Time unavailable";
}
class ReceiptLedger extends HTMLElement {
  connectedCallback() {
    this.burn = this.dataset.ledger === "burn";
    this.account = this.burn
      ? official.account
      : quoteAccount(this.dataset.person).toBase58();
    this.owner = this.burn
      ? official.creator
      : vault(this.dataset.person).toBase58();
    this.events = new Map(
      (seed[this.account] || []).map((r) => [rowKey(r), r]),
    );
    this.checked = new Set();
    this.projects = new Map();
    this.limit = 10;
    this.status = "Checking finalized records…";
    this.paint();
    const initial = this.refresh(false);
    if (this.burn) {
      const checkpoint = initial.then(
        () => this.archiveHead || seed[this.account][0].signature,
      );
      this.live = watchOfficialBurns(
        checkpoint,
        (rows) => {
          for (const row of rows) this.events.set(rowKey(row), row);
          this.paint();
        },
        (message) => {
          this.liveStatus = message;
          this.paint();
        },
      );
    }
    this.timer = setInterval(() => {
      if (!document.hidden) this.refresh(false);
    }, 60000);
    this.onclick = (e) => {
      const action = e.target.closest("button")?.dataset.action;
      if (action === "more") {
        this.limit += 10;
        this.paint();
      }
      if (action === "older") this.refresh(true);
      if (action === "refresh") {
        this.live?.scan();
        this.refresh(false);
      }
    };
  }
  disconnectedCallback() {
    clearInterval(this.timer);
    this.live?.stop();
  }
  setProjects(records) {
    if (!this.projects || this.burn) return;
    this.projects = new Map(
      records
        .filter((r) => r.id === this.dataset.person)
        .map((r) => [r.mint, r]),
    );
    this.paint();
  }
  async refresh(older) {
    if (this.busy || !this.isConnected) return;
    this.busy = true;
    try {
      if (this.burn) {
        const response = await fetch(indexURL, {
          cache: "no-store",
          credentials: "omit",
          signal: AbortSignal.timeout(9000),
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (
          data.mint !== official.mint ||
          data.account !== official.account ||
          !Array.isArray(data.rows)
        )
          throw Error();
        for (const r of data.rows) {
          if (
            r.kind !== "burn" ||
            r.mint !== official.mint ||
            !/^\d+$/.test(r.raw) ||
            !Number.isSafeInteger(r.slot) ||
            !Number.isSafeInteger(r.time) ||
            !/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(r.signature)
          )
            throw Error();
          this.events.set(rowKey(r), r);
        }
        if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(data.head))
          this.archiveHead = data.head;
        this.status = "Indexed from finalized Solana transactions.";
      } else {
        const address = quoteAccount(this.dataset.person);
        const page = await read(
          (c) =>
            c.getSignaturesForAddress(
              address,
              { limit: 12, ...(older ? { before: this.cursor } : {}) },
              "finalized",
            ),
          true,
        );
        for (let i = 0; i < page.length; i += 3) {
          await Promise.all(
            page
              .slice(i, i + 3)
              .filter((s) => !s.err && !this.checked.has(s.signature))
              .map(async (s) => {
                const rows = await read(async (c) => {
                  const tx = await tradeReceipt(c, s.signature);
                  if (
                    tx.transaction.signatures[0] !== s.signature ||
                    (!tx.meta.innerInstructions &&
                      (!tx.meta.logMessages ||
                        tx.meta.logMessages.some((l) =>
                          /invoke \[[2-9]/.test(l),
                        )))
                  )
                    throw Error("Incomplete receipt");
                  return ledgerRows(tx, this.account, this.owner);
                }, true);
                for (const r of rows) this.events.set(rowKey(r), r);
                this.checked.add(s.signature);
              }),
          );
        }
        // If several pages arrived between reads, rescan from the new head to cover that gap.
        if (
          older ||
          !this.initialized ||
          (page.length === 12 &&
            this.head &&
            !page.some((s) => s.signature === this.head))
        ) {
          this.cursor = page.at(-1)?.signature;
          this.hasOlder = page.length === 12;
        }
        if (!older) this.head = page[0]?.signature;
        this.initialized = true;
        this.status = this.hasOlder
          ? "Recent receipts checked. Earlier vault activity is available."
          : "Finalized receipts checked.";
      }
    } catch {
      this.status =
        "Live check unavailable. Showing previously verified receipts.";
    } finally {
      this.busy = false;
      if (this.isConnected) this.paint();
    }
  }
  paint() {
    const all = [...this.events.values()].sort(
      (a, b) => b.slot - a.slot || a.signature.localeCompare(b.signature),
    );
    const mint = this.dataset.mint;
    const transfers = all.filter(
      (r) =>
        this.burn ||
        (r.kind === "distribution" &&
          (mint ? r.mint === mint : this.projects.has(r.mint))),
    );
    const sum = transfers.reduce((a, r) => a + BigInt(r.raw), 0n);
    const makeList = (entries, kind) =>
      entries.length
        ? '<ul class="ledger-rows">' +
          entries
            .slice(0, this.limit)
            .map((r) => {
              const project = this.projects.get(r.mint);
              const label =
                kind === "burn"
                  ? "Token burn"
                  : kind === "claim"
                    ? "Vault withdrawal"
                    : project?.name || "Distribution to vault";
              const title =
                project && !mint
                  ? '<a href="#/coin/' +
                    esc(project.signature) +
                    '">' +
                    esc(label) +
                    "</a>"
                  : esc(label);
              const amount = this.burn
                ? tokenUnits(r.raw) + " BITPACK"
                : formatWBTC(r.raw) + " WBTC";
              return (
                "<li><span><b>" +
                title +
                "</b><small>" +
                esc(date(r.time)) +
                '</small></span><span class="ledger-value"><strong>' +
                esc(amount) +
                "</strong>" +
                out("https://solscan.io/tx/" + r.signature, "View receipt") +
                "</span></li>"
              );
            })
            .join("") +
          "</ul>"
        : '<p class="note">No verified ' +
          (kind === "claim"
            ? "claims"
            : kind === "burn"
              ? "burns"
              : "distributions") +
          " in the receipts shown.</p>";
    const claims =
      !this.burn && !mint ? all.filter((r) => r.kind === "claim") : [];
    let body = this.burn
      ? '<h2>Official burn history</h2><p>Finalized burns of $BITPACK from the creator’s token account. Each receipt records a reduction in supply.</p><div class="ledger-stats"><div><small>Verified burned</small><strong>' +
        tokenUnits(sum) +
        " BITPACK</strong></div><div><small>Burn transactions</small><strong>" +
        transfers.length +
        "</strong></div></div>" +
        makeList(transfers, "burn") +
        '<div class="actions">' +
        out(
          "https://solscan.io/account/" + official.creator,
          "Creator wallet",
        ) +
        out(
          "https://solscan.io/account/" + official.account,
          "Tracked token account",
        ) +
        "</div>"
      : '<h2>WBTC reward ledger</h2><p>Confirmed transfers from paired projects into this contributor’s WBTC vault.</p><div class="ledger-stats">' +
        (mint
          ? '<div><small>Lifetime creator fees earned</small><strong data-project-earned="' +
            esc(mint) +
            '">' +
            esc(projectEarnedText(mint)) +
            "</strong></div>"
          : "") +
        "<div><small>Distributed in listed receipts</small><strong>" +
        formatWBTC(sum) +
        " WBTC</strong></div></div>" +
        makeList(transfers, "distribution") +
        (mint
          ? ""
          : '<h3>Vault claims</h3><p class="note">Withdrawals from this GitHub-linked vault may include rewards from several coins.</p>' +
            makeList(claims, "claim"));
    const button = (action, label) =>
      '<button class="btn lineb" type="button" data-action="' +
      action +
      '">' +
      label +
      "</button>";
    const html =
      body +
      '<div class="actions">' +
      (Math.max(transfers.length, claims.length) > this.limit
        ? button("more", "Show more receipts")
        : "") +
      (this.hasOlder ? button("older", "Check older activity") : "") +
      button("refresh", "Refresh") +
      '</div><p class="note ledger-status">' +
      esc(this.liveStatus || this.status) +
      "</p>";
    if (html !== this.lastHTML) {
      this.innerHTML = html;
      this.lastHTML = html;
    }
  }
}
customElements.define("receipt-ledger", ReceiptLedger);
