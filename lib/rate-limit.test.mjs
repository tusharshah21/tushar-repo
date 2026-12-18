import assert from "node:assert/strict";
import test from "node:test";

import { isRateLimited } from "./rate-limit.ts";

const MIN = 60_000;

test("allows 5 requests a minute per IP, then recovers", () => {
  for (let i = 0; i < 5; i++) assert.equal(isRateLimited("a", i), false);
  assert.equal(isRateLimited("a", 5), true);
  assert.equal(isRateLimited("b", 5), false);
  assert.equal(isRateLimited("a", MIN), false);
});

test("allows 20 requests a day per IP", () => {
  for (let i = 0; i < 20; i++) assert.equal(isRateLimited("c", i * MIN), false);
  assert.equal(isRateLimited("c", 20 * MIN), true);
  assert.equal(isRateLimited("c", 24 * 60 * MIN), false); // the first one has aged out
});
