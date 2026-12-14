import { groups, groupOptions, personOptions, roleText } from "./directory.js";
import { rewardPicker } from "./reward-picker.js";
import { avatar, esc, heading, rows, out, safeHTTP } from "./ui.js";
import { CREATOR_FEE_BPS, creatorFeePercent } from "./amounts.js";
const creatorRate = creatorFeePercent(CREATOR_FEE_BPS);
const $ = (s) => document.querySelector(s),
  key = "satpack.create.v1",
  pendingKey = "satpack.receipt.v1";
const fields = [
  "name",
  "symbol",
  "description",
  "group",
  "person",
  "website",
  "x",
  "telegram",
  "buySol",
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
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const chosen = params.get("contributor");
  const group = params.get("group");
  const explicit = people.find((p) => p.login === chosen);
  const selected = explicit || people.find((p) => p.login === initial.person);
  if (Object.hasOwn(groups, group) && (!explicit || explicit.groups.includes(group))) {
    initial.group = group;
    initial.person = selected?.groups.includes(group) ? selected.login : "";
  } else if (selected) {
    initial.person = selected.login;
    if (!selected.groups.includes(initial.group))
      initial.group = selected.groups.includes("quantum") && selected.research ? "quantum" : selected.groups[0];
  }
  const d = initial;
  return (
    heading(
      "Creation studio",
      "Create a coin.",
      "Launch on pump.fun with a WBTC pair and a permanent reward allocation for the contributor or researcher you choose.",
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
      '<div class="upload"><img id="preview" class="art" alt="Selected token artwork" hidden><span class="filepick"><span class="filebtn">Choose file</span><span class="filename" id="artName">No file selected</span><input type="file" id="art" aria-label="Choose token artwork file" aria-describedby="artName" accept="image/png,image/jpeg,image/webp"></span></div>',
      "Square PNG, JPEG or WebP, up to 5 MB. BitPack prepares a web-sized image for permanent storage.",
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
      "group",
      "Support direction",
      '<select id="group" required>' +
        groupOptions(d.group, "Choose a direction") +
        "</select>",
    ) +
    field(
      "person",
      "Reward recipient",
      '<select id="person" required ' +
        (!groups[d.group] ? "disabled" : "") +
        ">" +
        personOptions(people, d.group, d.person) +
        "</select>",
    ) +
    '<div id="recipientInfo"></div></section><section class="panel"><h2>Market settings</h2>' +
    rows([
      ["Network", "Solana mainnet"],
      ["Issuance", "pump.fun"],
      ["Quote asset", "Wormhole WBTC"],
      ["Creator fee per trade", creatorRate + " in WBTC"],
      ["Creator reward destination", "100% to the selected vault"],
    ]) +
    field(
      "buySol",
      "First buy · SOL (optional)",
      input(
        "buySol",
        d.buySol || "0",
        'inputmode="decimal" placeholder="0.05"',
      ),
      "Enter SOL to convert to WBTC and buy your coin at launch. Leave at zero to skip. SOL also pays network fees and account rent.",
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
    '</div></section></div><aside class="panel sticky"><span class="eyebrow">Launch summary</span><h2 id="summaryName">Your coin</h2><div id="summary"></div><button type="submit" class="btn duckb wide" id="review">Review launch</button><div id="reviewBox"></div><div id="studioStatus" class="notice statusrole" role="status"></div><div id="receipt"></div></aside></div></form>'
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
function receipt(sig, text, showAllocation = false) {
  const el = $("#receipt");
  if (el)
    el.innerHTML =
      '<p class="note">' +
      esc(text) +
      " " +
      out("https://solscan.io/tx/" + sig, "Open receipt") +
      (showAllocation ? ' · <a class="textlink" href="#/coin/' + esc(sig) + '?view=allocation">Check launch allocation</a>' : "") + "</p>";
}
function check(d, people) {
  if (new TextEncoder().encode(d.name).length > 32 || !d.name)
    throw Error("Coin name must be 1–32 UTF-8 bytes.");
  if (!/^[A-Z0-9]{1,10}$/.test(d.symbol) || !d.description)
    throw Error("Add a ticker and description.");
  if (!people.some((p) => p.login === d.person && p.groups.includes(d.group)))
    throw Error("Select a contributor.");
  if (!/^\d{1,9}(\.\d{1,9})?$/.test(d.buySol || "0"))
    throw Error(
      "First buy must be a nonnegative SOL amount with up to nine decimals.",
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
      ["Direction", esc(groups[d.group] || "Choose direction")],
      ["Recipient", esc(p?.name || "Choose recipient")],
      ["Quote asset", "WBTC"],
      ["First buy", esc(d.buySol || "0") + " SOL"],
      ["Creator fee per trade", creatorRate],
      ["Contributor share of fee", "100%"],
    ]);
    $("#recipientInfo").innerHTML = p
      ? '<div class="ident" style="margin-top:12px">' +
        avatar(p) + "<span>" +
        esc(p.name) +
        '<br><small class="monoSmall">GitHub #' +
        esc(p.id) +
        "</small><br><small>" +
        esc(roleText(p, d.group)) +
        "</small></span></div>" +
        (vaultAPI
          ? '<h3>WBTC vault address</h3><a class="textlink code" href="#/vault/' +
            esc(p.login) +
            '">' +
            vaultAPI.quoteAccount(p.id).toBase58() +
            "</a>"
          : "")
      : "";
    $("#uploadPart").hidden = d.mode !== "upload";
    $("#uriPart").hidden = d.mode !== "uri";
    $("#socialPanel").hidden = d.mode === "uri";
    const preview = $("#preview");
    preview.hidden = !artURL;
    if (artURL && preview.getAttribute("src") !== artURL) preview.src = artURL;
    if (!artURL) preview.removeAttribute("src");
    $("#artName").textContent =
      $("#art").files?.[0]?.name || blob?.displayName || "No file selected";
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
  const syncGroup = rewardPicker($("#group"));
  const syncPerson = rewardPicker($("#person"));
  $("#group").oninput = $("#group").onchange = () => {
    const group = $("#group").value;
    const list = $("#person");
    const selected = list.value;
    list.innerHTML = personOptions(people, group, selected);
    list.disabled = !groups[group];
    syncPerson();
  };
  form.oninput = invalidate;
  form.onchange = invalidate;
  $("#art").onchange = async (e) => {
    const selected = e.target.files[0];
    $("#artName").textContent = selected?.name || "No file selected";
    blob = null;
    if (artURL) URL.revokeObjectURL(artURL);
    artURL = "";
    update();
    if (!selected) return;
    try {
      const b = await artwork(selected);
      if ($("#art")?.files[0] !== selected) return;
      blob = b;
      blob.displayName = selected.name;
      artURL = URL.createObjectURL(blob);
      update();
    } catch (err) {
      if ($("#art")?.files[0] !== selected) return;
      e.target.value = "";
      update();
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
  if (pending?.sig) receipt(pending.sig, "Last submitted launch.", pending.confirmed === true);
  function lock(yes) {
    busy = yes;
    for (const el of form.querySelectorAll("input,select,textarea,button"))
      el.disabled = yes;
    if (!yes) $("#person").disabled = !groups[$("#group").value];
    syncGroup();
    syncPerson();
  }
  const broken = (err) => msg(err.message || String(err), true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const d = values(),
      reviewRevision = revision;
    try {
      check(d, people);
      const p = people.find((p) => p.login === d.person),
        api = await import("./protocol.js");
      const box = $("#reviewBox");
      if (d.mode === "uri") await verifyMetadata(d);
      if (!form.isConnected || reviewRevision !== revision) return;
      box.innerHTML =
        '<div class="notice"><b>Review permanent allocation</b><p>GitHub @' +
        esc(p.login) +
        ' receives the full ' + creatorRate + ' creator fee in WBTC on each bonding-curve and official PumpSwap trade. This split locks at launch.</p><h3>WBTC vault address</h3><p class="code">' +
        api.quoteAccount(p.id).toBase58() +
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
            " · " + creatorRate + " creator fee in WBTC, 100% to this contributor</p><p>First buy cap: " +
            esc(d.buySol || "0") +
            " SOL.</p>" +
            (ctx.conversion
              ? rows([
                  [
                    "Estimated WBTC output",
                    api.formatWBTC(ctx.conversion.expected),
                  ],
                  [
                    "Minimum WBTC / first buy",
                    api.formatWBTC(ctx.conversion.minimum),
                  ],
                  ["Swap slippage", "0.50%"],
                ]) + "<p>Any WBTC above the minimum stays in your wallet.</p>"
              : "") +
            "<p>Estimated network fees: " +
            (ctx.feeLamports / 1e9).toFixed(9) +
            " SOL, plus account rent.</p>" +
            (ctx.setup
              ? "<p>Lookup-table setup (" +
                ctx.setup.batches.length +
                " transaction(s)). Estimated table rent: " +
                (ctx.setup.rent / 1e9).toFixed(6) +
                " SOL.</p>"
              : "") +
            (ctx.accountSetup.length
              ? "<p>Your wallet needs a setup transaction for " +
                ctx.accountSetup.length +
                " token account(s). Estimated refundable account rent: " +
                (ctx.accountRent / 1e9).toFixed(9) +
                " SOL.</p>"
              : "") +
            '<p>Launch-account rent also applies. Your wallet shows the simulation before signing.</p></div><button type="button" class="btn duckb wide" id="signLaunch">Approve in wallet</button>';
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
                        : type === "accounts"
                          ? "Token-account setup."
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
                JSON.stringify({ sig, unresolved: false, confirmed:true }),
              );
              window.dispatchEvent(new Event("bitpack-launched"));
              location.hash = "/coin/" + sig + "?view=allocation";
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
        if (!status.err) localStorage.setItem(pendingKey, JSON.stringify({...p, confirmed:true}));
        receipt(
          p.sig,
          status.err ? "Previous launch failed." : "Previous launch confirmed.", !status.err,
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
