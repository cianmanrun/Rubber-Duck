import fs from "node:fs";
import path from "node:path";
import { statusEndpoint, publicHeaders } from "../src/distribution-feed.js";

const secretPath = path.join(process.env.LOCALAPPDATA, "BitPack", "DistributionStatus", "publisher.key");
let lastStates, lastSent = 0, sending = false;
export async function publishStatus(states, checked) {
  if (sending) return;
  const key = JSON.stringify(states);
  if (key === lastStates && Date.now() - lastSent < 45000) return;
  if (!fs.existsSync(secretPath)) return;
  sending = true;
  try {
    const response = await fetch(statusEndpoint + "/rpc/bitpack_publish_distribution", {
      method: "POST", headers: { ...publicHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({secret: fs.readFileSync(secretPath,"utf8").trim(), observed: checked, states}),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw Error("Distribution status HTTP " + response.status);
    lastStates = key; lastSent = Date.now();
  } finally { sending = false; }
}
