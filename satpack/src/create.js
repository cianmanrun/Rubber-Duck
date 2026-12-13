import { esc, heading, icon, rows, out, safeHTTP } from "./ui.js";
const $ = (s) => document.querySelector(s),
  key = "satpack.create.v1",
  pendingKey = "satpack.receipt.v1";
const fields = [
  "name",
  "symbol",
  "description",
  "person",
  "website",
  "x",
  "telegram",
  "buy",
  "mode",
  "uri",
];
let vaultAPI = null;
let initial = {},
  blob = null,
  artURL = "",
  busy = false,
  version = 0,
  prepared = null,
  confirmedURI = "";
try {
  initial = JSON.parse(localStorage.getItem(key) || "{}");
} catch {}
function field(id, label, html, help = "") {
  return (
    '<div class="field"><label for="' +
    id +
    '">' +
    label +
    "</label>" +
    html +
    (help ? "<small>" + help + "</small>" : "") +
    "</div>"
  );
}
function input(id, value, attrs = "") {
  return (
    '<input id="' +
    id +
    '" name="' +
    id +
    '" value="' +
    esc(value || "") +
    '" ' +
    attrs +
    ">"
  );
}
export function page(people) {
  const chosen = new URLSearchParams(location.hash.split("?")[1] || "").get(
    "contributor",
  );
  if (chosen && people.some((p) => p.login === chosen)) initial.person = chosen;
  const d = initial;
  return (
    heading(
      "Creation studio",
      "Create a coin.",
      "Launch on pump.fun with a WBTC pair and a permanent creator-reward route to one Bitcoin Core contributor.",
    ) +
    '<form id="studio"><div class="workspace"><div><section class="panel"><h2>Coin identity</h2><div class="fields">' +
    field(
      "name",
      "Coin name",
      input(
        "name",
        d.name,
        'required maxlength="32" placeholder="e.g. Orange Satellite"',
      ),
    ) +
    field(
      "symbol",
      "Ticker",
      input(
        "symbol",
        d.symbol,
        'required maxlength="10" pattern="[A-Za-z0-9]{1,10}" placeholder="e.g. ORBIT"',
      ),
    ) +
    "</div>" +
    field(
      "description",
      "Description",
      '<textarea id="description" maxlength="1000" required placeholder="What is this coin about?">' +
        esc(d.description) +
        "</textarea>",
    ) +
    field(
      "mode",
      "Artwork & metadata",
      '<select id="mode"><option value="upload">Upload artwork from this device</option><option value="uri" ' +
        (d.mode === "uri" ? "selected" : "") +
        ">Use an existing metadata URI</option></select>",
    ) +
    '<div id="uploadPart">' +
    field(
      "art",
      "Token artwork",
      '<div class="upload"><img id="preview" class="art" alt="Artwork preview"><input type="file" id="art" accept="image/png,image/jpeg,image/webp"></div>',
      "Square PNG, JPEG or WebP, up to 5 MB. SatPack prepares a web-sized image for permanent storage.",
    ) +
    '</div><div id="uriPart">' +
    field(
      "uri",
      "Metadata URI",
      input("uri", d.uri, 'placeholder="https://… or ipfs://…"'),
      "The metadata must match the reviewed name, ticker and description and include a public image.",
    ) +
    '</div></section><section class="panel"><h2>Reward recipient</h2><p>All creator rewards from this coin go to the GitHub vault of the contributor you choose.</p>' +
    field(
      "person",
      "Bitcoin Core contributor",
      '<select id="person" required><option value="">Choose a contributor</option>' +
        people
          .map(
            (p) =>
              '<option value="' +
              esc(p.login) +
              '" ' +
              (d.person === p.login ? "selected" : "") +
              ">" +
              esc(p.name) +
              " · @" +
              esc(p.login) +
              "</option>",
          )
          .join("") +
        "</select>",
    ) +
    '<div id="recipientInfo"></div></section><section class="panel"><h2>Market settings</h2>' +
    rows([
      ["Network", "Solana mainnet"],
      ["Issuance", "pump.fun"],
      ["Quote asset", "Wormhole WBTC"],
      ["Creator reward destination", "100% to the selected vault"],
    ]) +
    field(
      "buy",
      "First buy · WBTC (optional)",
      input(
        "buy",
        d.buy || "0",
        'inputmode="decimal" placeholder="0.00000000"',
      ),
      "Leave at zero to launch without buying. SOL pays network fees and account rent.",
    ) +
    '</section><section class="panel" id="socialPanel"><h2>Project links</h2><p>Optional links included in the published coin metadata.</p>' +
    field(
      "website",
      "Website",
      input("website", d.website, 'type="url" placeholder="https://"'),
    ) +
    '<div class="fields">' +
    field(
      "x",
      "X",
      input("x", d.x, 'type="url" placeholder="https://x.com/…"'),
    ) +
    field(
      "telegram",
      "Telegram",
      input("telegram", d.telegram, 'type="url" placeholder="https://t.me/…"'),
    ) +
    '</div></section></div><aside class="panel sticky"><span class="eyebrow">Launch summary</span><h2 id="summaryName">Your coin</h2><div id="summary"></div><button type="submit" class="btn duckb wide" id="review">Review launch ' +
    icon("arrow") +
    '</button><div id="reviewBox"></div><div id="studioStatus" class="notice statusrole" role="status"></div><div id="receipt"></div></aside></div></form>'
  );
}
function values() {
  const d = {};
  for (const k of fields) d[k] = $("#" + k).value.trim();
  d.symbol = d.symbol.toUpperCase();
  return d;
}
function persist(d) {
  initial = d;
  try {
    localStorage.setItem(key, JSON.stringify(d));
  } catch {}
}
function uri(s) {
  if (/^ipfs:\/\/[a-zA-Z0-9]+(?:\/[\w.\-/]+)?$/.test(s))
    return "https://ipfs.io/ipfs/" + s.slice(7);
  return safeHTTP(s);
}
async function artwork(file) {
  if (
    !file ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error("Choose a PNG, JPEG or WebP no larger than 5 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const c = document.createElement("canvas");
    const n = Math.min(640, Math.max(bitmap.width, bitmap.height));
    c.width = n;
    c.height = n;
    const ctx = c.getContext("2d");
    const scale = n / Math.max(bitmap.width, bitmap.height);
    ctx.drawImage(
      bitmap,
      (n - bitmap.width * scale) / 2,
      (n - bitmap.height * scale) / 2,
      bitmap.width * scale,
      bitmap.height * scale,
    );
    for (const quality of [0.86, 0.68, 0.48, 0.3]) {
      const b = await new Promise((r) => c.toBlob(r, "image/webp", quality));
      if (b && b.size < 98 * 1024) return b;
    }
    throw Error("Choose a simpler or smaller image.");
  } finally {
    bitmap.close();
  }
}
function msg(t, bad = false) {
  const box = $("#studioStatus");
  if (!box) return;
  box.classList.toggle("error", bad);
  box.textContent = t;
}
function receipt(sig, text) {
  const el = $("#receipt");
  if (el)
    el.innerHTML =
      '<p class="note">' +
      esc(text) +
      " " +
      out("https://solscan.io/tx/" + sig, "Open receipt") +
      "</p>";
}
function check(d, people) {
  if (new TextEncoder().encode(d.name).length > 32 || !d.name)
    throw Error("Coin name must be 1–32 UTF-8 bytes.");
  if (!/^[A-Z0-9]{1,10}$/.test(d.symbol) || !d.description)
    throw Error("Add a ticker and description.");
  if (!people.some((p) => p.login === d.person))
    throw Error("Select a contributor.");
  if (!/^\d{1,9}(\.\d{1,8})?$/.test(d.buy || "0"))
    throw Error(
      "First buy must be a nonnegative WBTC amount with up to eight decimals.",
    );
  if (d.mode === "upload" && !blob)
    throw Error("Choose your coin artwork first.");
  if (
    d.mode === "uri" &&
    (!uri(d.uri) || new TextEncoder().encode(d.uri).length > 200)
  )
    throw Error("Enter a public metadata URI up to 200 bytes.");
  for (const k of ["website", "x", "telegram"])
    if (d.mode === "upload" && d[k] && !safeHTTP(d[k]))
      throw Error("Social links must start with https://.");
}
async function verifyMetadata(d) {
  const response = await fetch(uri(d.uri), {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("The metadata URL could not be read.");
  const data = await response.json();
  if (
    data.name !== d.name ||
    data.symbol !== d.symbol ||
    data.description !== d.description ||
    !uri(data.image || "")
  )
    throw Error(
      "The metadata name, ticker, description or image does not match the form.",
    );
}
export function mount({ people, getWallet, connect, toast }) {
  const form = $("#studio");
  busy = false;
  prepared = null;
  confirmedURI = "";
  let revision = ++version;
  const update = () => {
    if (!form.isConnected) return;
    const d = values();
    persist(d);
    const p = people.find((p) => p.login === d.person);
    $("#summaryName").textContent = d.name || "Your coin";
    $("#summary").innerHTML = rows([
      ["Ticker", esc(d.symbol ? "$" + d.symbol : "—")],
      ["Contributor", esc(p?.name || "Choose recipient")],
      ["Quote asset", "WBTC"],
      ["First buy", esc(d.buy || "0") + " WBTC"],
      ["Creator allocation", "100%"],
    ]);
    $("#recipientInfo").innerHTML = p
      ? '<div class="ident" style="margin-top:12px"><img class="avatar" src="./' +
        esc(p.image) +
        '" alt=""><span>' +
        esc(p.name) +
        '<br><small class="monoSmall">GitHub #' +
        esc(p.id) +
        "</small></span></div>" +
        (vaultAPI
          ? '<h3>Contributor vault</h3><a class="textlink code" href="#/vault/' +
            esc(p.login) +
            '">' +
            vaultAPI.vault(p.id).toBase58() +
            " ↗</a>"
          : "")
      : "";
    $("#uploadPart").hidden = d.mode !== "upload";
    $("#uriPart").hidden = d.mode !== "uri";
    $("#socialPanel").hidden = d.mode === "uri";
    $("#preview").src = artURL || "./mark.svg";
  };
  const invalidate = () => {
    if (busy) return;
    revision = ++version;
    prepared = null;
    confirmedURI = "";
    $("#reviewBox").innerHTML = "";
    msg("");
    update();
  };
  form.oninput = invalidate;
  form.onchange = invalidate;
  $("#art").onchange = async (e) => {
    const selected = e.target.files[0];
    blob = null;
    if (artURL) URL.revokeObjectURL(artURL);
    artURL = "";
    if (!selected) {
      update();
      return;
    }
    try {
      const b = await artwork(selected);
      if ($("#art")?.files[0] !== selected) return;
      blob = b;
      artURL = URL.createObjectURL(blob);
      update();
    } catch (err) {
      msg(err.message, true);
    }
  };
  update();
  import("./protocol.js")
    .then((api) => {
      vaultAPI = api;
      update();
    })
    .catch(() => {});
  let pending;
  try {
    pending = JSON.parse(localStorage.getItem(pendingKey));
  } catch {}
  if (pending?.sig) receipt(pending.sig, "Last submitted launch.");
  function lock(yes) {
    busy = yes;
    for (const el of form.querySelectorAll("input,select,textarea,button"))
      el.disabled = yes;
  }
  const broken = (err) => msg(err.message || String(err), true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const d = values();
    try {
      check(d, people);
      const p = people.find((p) => p.login === d.person),
        api = await import("./protocol.js");
      const box = $("#reviewBox");
      if (d.mode === "uri") await verifyMetadata(d);
      if (!form.isConnected) return;
      box.innerHTML =
        '<div class="notice"><b>Review permanent allocation</b><p>GitHub @' +
        esc(p.login) +
        ' receives all creator rewards. This split locks at launch.</p><p class="code">' +
        api.vault(p.id).toBase58() +
        '</p></div><p class="note">' +
        (d.mode === "upload"
          ? "Continuing publishes the artwork and metadata to Arweave using two wallet messages. "
          : "") +
        'You will see setup rent, if needed, before approving a transaction.</p><button id="prepare" class="btn lineb wide" type="button">Connect & prepare</button>';
      msg("");
      box.scrollIntoView({ block: "nearest", behavior: "smooth" });
      $("#prepare").onclick = async () => {
        const w = getWallet();
        if (!w?.publicKey) {
          connect();
          return;
        }
        try {
          const old = JSON.parse(localStorage.getItem(pendingKey) || "null");
          if (old?.unresolved)
            throw Error(
              "A previous launch is awaiting reconciliation. Check its receipt below before trying again.",
            );
          lock(true);
          const rev = revision;
          let meta = d.uri;
          if (d.mode === "upload") {
            if (!confirmedURI)
              confirmedURI = await (
                await import("./storage.js")
              ).publish(w, d, blob, msg);
            meta = confirmedURI;
          }
          msg("Checking mainnet, WBTC eligibility and transaction size…");
          prepared = await api.prepare(w, p, { ...d, uri: meta });
          if (!form.isConnected || rev !== revision) return;
          const ctx = prepared;
          box.innerHTML =
            '<div class="notice"><b>Ready for wallet approval</b><p>' +
            esc(d.name) +
            " / WBTC · " +
            esc(p.name) +
            " · 100% creator share</p><p>First buy cap: " +
            esc(d.buy || "0") +
            " WBTC.</p>" +
            (ctx.setup
              ? "<p>One setup transaction creates an address lookup table. Estimated table rent: " +
                (ctx.setup.rent / 1e9).toFixed(6) +
                " SOL.</p>"
              : "") +
            '<p>Network fees and launch-account rent also apply. Your wallet shows the simulation before signing.</p></div><button type="button" class="btn duckb wide" id="signLaunch">Approve in wallet</button>';
          msg("");
          $("#signLaunch").onclick = async () => {
            if (busy) return;
            lock(true);
            let launchSig;
            try {
              const sig = await api.execute(
                ctx,
                w,
                (type, message, expires) => {
                  if (type === "wallet") msg(message);
                  else {
                    receipt(
                      message,
                      type === "launch"
                        ? "Launch submitted."
                        : "Lookup-table setup.",
                    );
                    if (type === "launch") {
                      launchSig = message;
                      localStorage.setItem(
                        pendingKey,
                        JSON.stringify({
                          sig: message,
                          expires,
                          unresolved: true,
                        }),
                      );
                    }
                  }
                },
              );
              localStorage.setItem(
                pendingKey,
                JSON.stringify({ sig, unresolved: false }),
              );
              window.dispatchEvent(new Event("satpack-launched"));
              location.hash = "/coin/" + sig;
            } catch (err) {
              broken(err);
              if (launchSig) {
                receipt(launchSig, "Check confirmation before retrying.");
                await reconcile();
              }
            } finally {
              if (form.isConnected) {
                lock(false);
                if (launchSig) $("#signLaunch").disabled = true;
              }
            }
          };
        } catch (err) {
          broken(err);
        } finally {
          if (form.isConnected) lock(false);
        }
      };
    } catch (err) {
      broken(err);
    }
  };
  async function reconcile() {
    const p = JSON.parse(localStorage.getItem(pendingKey) || "null");
    if (!p?.unresolved) return;
    try {
      const api = await import("./protocol.js");
      const status = await api.read(
        async (c) =>
          (
            await c.getSignatureStatuses([p.sig], {
              searchTransactionHistory: true,
            })
          ).value[0],
      );
      if (
        !status &&
        p.expires &&
        (await api.read((c) => c.getBlockHeight("finalized"))) > p.expires
      ) {
        p.unresolved = false;
        localStorage.setItem(pendingKey, JSON.stringify(p));
        receipt(
          p.sig,
          "The previous blockhash expired without a confirmed receipt. Review before retrying.",
        );
      } else if (
        status &&
        (status.err ||
          ["confirmed", "finalized"].includes(status.confirmationStatus))
      ) {
        p.unresolved = false;
        localStorage.setItem(pendingKey, JSON.stringify(p));
        receipt(
          p.sig,
          status.err ? "Previous launch failed." : "Previous launch confirmed.",
        );
      } else if (form.isConnected) {
        receipt(p.sig, "Pending confirmation.");
        const r = document.createElement("button");
        r.type = "button";
        r.className = "btn lineb";
        r.textContent = "Check confirmation";
        r.onclick = reconcile;
        $("#receipt").append(r);
      }
    } catch {
      if (form.isConnected)
        msg(
          "Confirmation is temporarily unavailable. Check your receipt.",
          true,
        );
    }
  }
  reconcile().catch(() => {});
}
