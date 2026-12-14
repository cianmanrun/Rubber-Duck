import { PublicKey } from "@solana/web3.js";
import { read } from "./protocol.js";
import { tradeReceipt } from "./creator-rewards.js";
import { official, ledgerRows } from "./ledger-receipts.js";

const key = new PublicKey(official.account);
const wsURL = "wss://solana-rpc.publicnode.com";
const signaturePattern = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

// Notifications prompt an immediate finalized receipt read. Only a contiguous
// signature scan advances the cursor, so reconnects cannot skip an event.
export function watchOfficialBurns(checkpoint, onRows, onStatus) {
  let head = checkpoint,
    socket,
    subscription,
    reconnect,
    handshake,
    polling;
  let stopped = false,
    scanning = false,
    healthyRead = false,
    attemptedRead = false,
    backoff = 1000;
  const receipts = new Map();
  function status() {
    if (stopped) return;
    if (subscription != null && healthyRead)
      onStatus("Live · finalized Solana burns");
    else if (healthyRead) onStatus("Checking finalized burns every 5 seconds");
    else if (attemptedRead)
      onStatus("Reconnecting to mainnet · showing verified burns");
    else onStatus("Connecting to live burn receipts…");
  }
  function verify(signature, slot) {
    if (!receipts.has(signature)) {
      const task = read(async (c) => {
        const tx = await tradeReceipt(c, signature);
        if (
          tx.transaction.signatures[0] !== signature ||
          tx.slot !== slot ||
          (!Array.isArray(tx.meta.innerInstructions) &&
            (!tx.meta.logMessages ||
              tx.meta.logMessages.some((l) => /invoke \[[2-9]/.test(l))))
        )
          throw Error("Incomplete finalized burn receipt");
        return ledgerRows(tx, official.account, official.creator);
      })
        .then((rows) => {
          if (!stopped && rows.length) onRows(rows);
          if (receipts.size > 256)
            receipts.delete(receipts.keys().next().value);
        })
        .catch((e) => {
          receipts.delete(signature);
          throw e;
        });
      receipts.set(signature, task);
    }
    return receipts.get(signature);
  }
  async function scan() {
    if (scanning || stopped || document.hidden || !navigator.onLine) return;
    scanning = true;
    let before, newest;
    try {
      head = await head;
      while (!stopped) {
        const page = await read(async (c) => {
          const signatures = await c.getSignaturesForAddress(
            key,
            { limit: 32, before },
            "finalized",
          );
          if (!signatures.length) throw Error("Unreachable burn checkpoint");
          return signatures;
        });
        newest ??= page[0].signature;
        const anchor = page.findIndex((x) => x.signature === head);
        const pending = anchor < 0 ? page : page.slice(0, anchor);
        for (let i = 0; i < pending.length && !stopped; i += 3)
          await Promise.all(
            pending
              .slice(i, i + 3)
              .filter((x) => !x.err)
              .map((x) => verify(x.signature, x.slot)),
          );
        if (anchor >= 0) {
          head = newest;
          healthyRead = true;
          break;
        }
        if (page.length < 32 || page.at(-1).signature === before)
          throw Error("Incomplete burn history");
        before = page.at(-1).signature;
      }
    } catch {
      healthyRead = false;
    } finally {
      scanning = false;
      attemptedRead = true;
      status();
      if (!stopped) scheduleScan();
    }
  }
  function scheduleScan() {
    clearTimeout(polling);
    polling = setTimeout(
      scan,
      subscription != null && healthyRead ? 30000 : 5000,
    );
  }
  function connect() {
    if (stopped || socket || document.hidden || !navigator.onLine) return;
    const ws = new WebSocket(wsURL);
    socket = ws;
    handshake = setTimeout(() => ws.close(), 10000);
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "logsSubscribe",
          params: [
            { mentions: [official.account] },
            { commitment: "finalized" },
          ],
        }),
      );
    ws.onmessage = ({ data }) => {
      if (ws !== socket || stopped) return;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (msg.id === 1) {
        if (!Number.isInteger(msg.result)) {
          ws.close();
          return;
        }
        clearTimeout(handshake);
        subscription = msg.result;
        backoff = 1000;
        status();
        scan();
        return;
      }
      if (
        msg.method !== "logsNotification" ||
        msg.params?.subscription !== subscription
      )
        return;
      const result = msg.params.result,
        event = result?.value;
      if (
        event &&
        !event.err &&
        signaturePattern.test(event.signature) &&
        Number.isSafeInteger(result.context?.slot)
      )
        verify(event.signature, result.context.slot).catch(() => scan());
    };
    ws.onclose = () => {
      if (ws !== socket) return;
      clearTimeout(handshake);
      socket = null;
      subscription = null;
      status();
      if (!stopped && !document.hidden && navigator.onLine) {
        reconnect = setTimeout(connect, backoff);
        backoff = Math.min(30000, backoff * 2);
        scheduleScan();
      }
    };
  }
  function disconnect() {
    clearTimeout(reconnect);
    clearTimeout(handshake);
    clearTimeout(polling);
    const ws = socket;
    socket = null;
    subscription = null;
    if (ws) {
      ws.onmessage = null;
      ws.onclose = null;
      ws.onopen = null;
      ws.close();
    }
  }
  function resume() {
    if (document.hidden || !navigator.onLine) {
      disconnect();
      healthyRead = false;
      status();
      return;
    }
    connect();
    scan();
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("online", resume);
  window.addEventListener("offline", resume);
  resume();
  return {
    scan,
    stop() {
      stopped = true;
      disconnect();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", resume);
    },
  };
}
