import assert from "node:assert/strict";
import test from "node:test";

import { isRateLimited } from "./rate-limit.ts";

test("allows 10 requests a minute per IP, then recovers", () => {
  for (let i = 0; i < 10; i++) assert.equal(isRateLimited("a", i), false);
  assert.equal(isRateLimited("a", 10), true);
  assert.equal(isRateLimited("b", 10), false);
  assert.equal(isRateLimited("a", 60_000), false);
});
