import assert from "node:assert/strict";
import test from "node:test";

import { noteLimits, requestsLeft, withBudget } from "./budget.ts";

const HOUR = 3_600_000;
const link = (modelId, reserve) => ({ model: { modelId }, reserve });
const chain = [link("big", 15), link("small", 5), link("local")];
const left = (n) => ({ "x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": String(n) });
const modes = (now) => {
  const b = withBudget(chain, now);
  return b.mode + ":" + b.chain.map((l) => l.model.modelId).join(",");
};

test("reads Groq's headers and refills through the day", () => {
  assert.equal(requestsLeft("x"), Infinity);
  assert.equal(noteLimits("x", {}), undefined);
  assert.equal(noteLimits("x", left(10), 0), 10);
  assert.equal(requestsLeft("x", 0), 10);
  assert.equal(Math.round(requestsLeft("x", 2.4 * HOUR)), 20);
  assert.equal(requestsLeft("x", 48 * HOUR), 100);
});

test("skips models near their limit, and rests when nothing is left", () => {
  assert.equal(modes(0), "normal:big,small,local");
  noteLimits("big", left(14), 0);
  assert.equal(modes(0), "saving:small,local");
  noteLimits("small", left(3), 0);
  assert.equal(modes(0), "saving:local");
  assert.deepEqual(withBudget(chain.slice(0, 2), 0).mode, "resting");
  // 18 minutes later big has refilled to 15.25 and is back; small, at 4.25, is not.
  const later = withBudget(chain.slice(0, 2), 0.3 * HOUR);
  assert.equal(later.mode + ":" + later.chain.map((l) => l.model.modelId), "saving:big");
});
