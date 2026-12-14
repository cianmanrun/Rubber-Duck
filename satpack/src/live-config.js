export const origin = "https://yjgyrgnupehlofuiuzfb.supabase.co";
export const publicKey = "sb_publishable_nwYpVvIAo_6uqo9Jx3I58w_p9jhHCNC";
export async function readProjectRow(id = "official") {
  const response = await fetch(origin + "/rest/v1/bitpack_project?id=eq." + encodeURIComponent(id), {
    headers: { apikey: publicKey }, cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(5500),
  });
  if (!response.ok) throw Error("Project configuration unavailable");
  return (await response.json())[0];
}

export function watchProject(apply, id = "official") {
  const table = "bitpack_project";
  const filter = "id=eq." + id;
  let revision = 0;
  let connected = false;
  let reading = false;
  let catchUpPending = false;
  let lastRead = 0;
  function accept(row) {
    if (row?.id === id && Number.isSafeInteger(row.revision) &&
        row.revision > revision && apply(row)) revision = row.revision;
  }
  async function read() {
    if (reading || document.hidden) return;
    reading = true;
    lastRead = Date.now();
    try {
      accept(await readProjectRow(id));
    } catch {
      // Keep the last accepted revision while offline.
    } finally {
      reading = false;
      if (catchUpPending) {
        catchUpPending = false;
        read();
      }
    }
  }
  function catchUp() {
    if (reading) catchUpPending = true;
    else read();
  }
  read();
  import("@supabase/realtime-js").then(({ RealtimeClient }) => {
    const client = new RealtimeClient(origin.replace("https:", "wss:") + "/realtime/v1", {
      params: { apikey: publicKey },
    });
    client.channel("bitpack-project-" + id)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table, filter },
        (event) => accept(event.new))
      .on("system", {}, (event) => {
        if (event.extension === "postgres_changes") {
          connected = event.status === "ok";
          catchUp();
        }
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") connected = false;
        catchUp();
      });
  }).catch(() => {});
  setInterval(() => {
    if (Date.now() - lastRead >= (connected ? 45000 : 950)) read();
  }, 1000);
  document.addEventListener("visibilitychange", catchUp);
  window.addEventListener("online", catchUp);
  window.addEventListener("pageshow", catchUp);
}
