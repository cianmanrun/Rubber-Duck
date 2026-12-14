import test from "node:test";
import assert from "node:assert/strict";
import people from "../public/people.json" with { type: "json" };
import { directionTag, recordedDirection } from "../src/directions.js";
import { quoteAccount } from "../src/protocol.js";

test("a cross-listed recipient keeps one vault while each launch credits its selected direction", () => {
  const person = people.find((p) => p.login === "error0024");
  for (const group of ["quantum", "ethereum"]) {
    assert.equal(recordedDirection(person, directionTag(person, group).slice(1)), group);
  }
  assert.equal(recordedDirection(person, undefined), null);
  assert.equal(recordedDirection(person, "s"), null);
  assert.throws(() => directionTag(person, "solana"));
  const recipients = people.filter((p) => p.id);
  const vaults = recipients.map((p) => quoteAccount(p.id).toBase58());
  assert.equal(new Set(vaults).size, vaults.length);
});

test("every cross-network research entry cites a source and records its stage", () => {
  for (const group of ["solana", "ethereum"]) {
    const list = people.filter((p) => p.groups.includes(group));
    assert.ok(list.length);
    for (const p of list) {
      const research = p.researchByGroup?.[group] || p.research;
      assert.match(research.url, /^https:/);
      assert.ok(research.stage && research.detail);
      assert.equal(Boolean(p.login), Boolean(p.id));
    }
  }
});
