import assert from "node:assert/strict";
import test from "node:test";
import { monitorMessage } from "../src/distribution-feed.js";

test("fresh per-mint observations distinguish pending, prepared and failed transfers", () => {
  const checked = new Date().toISOString();
  const row = { checked, projects: { a:{state:"pending"}, b:{state:"sent"}, c:{state:"retry",reason:"credit"}, d:{state:"idle"} } };
  assert.match(monitorMessage(row,"a"),/detected/);
  assert.match(monitorMessage(row,"b"),/Waiting for onchain confirmation/);
  assert.match(monitorMessage(row,"c"),/Simulation/);
  assert.match(monitorMessage(row,"d"),/No fees waiting/);
  assert.match(monitorMessage(row,"unknown"),/to index/);
});
test("missing or stale worker data cannot be shown as an active watch", () => {
  assert.match(monitorMessage(null,"a"),/unavailable/);
  assert.match(monitorMessage({checked:"2000-01-01",projects:{a:{state:"sent"}}},"a"),/delayed/);
});
