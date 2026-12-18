import assert from "node:assert/strict";
import test from "node:test";

import { canFallBack, errorType, shortRetryMs } from "./errors.ts";

const err = (statusCode, retryAfter) => ({
  statusCode,
  responseHeaders: retryAfter === undefined ? {} : { "retry-after": retryAfter },
});

test("classifies provider errors", () => {
  assert.equal(errorType(err(429)), "rate_limit");
  assert.equal(errorType(err(503)), "overloaded");
  assert.equal(errorType(err(401)), "auth");
  assert.equal(errorType(err(403)), "auth");
  assert.equal(errorType(err(400)), "other");
  assert.equal(errorType(new Error("ECONNRESET")), "other");
  assert.equal(errorType(new DOMException("slow", "TimeoutError")), "timeout");
});

test("falls back on provider faults, not on bad requests", () => {
  for (const e of [err(429), err(500), err(503), err(401), new Error("ECONNRESET"), new DOMException("slow", "TimeoutError")])
    assert.equal(canFallBack(e), true);
  for (const e of [err(400), err(413), err(422)]) assert.equal(canFallBack(e), false);
});

test("retries the same provider only for waits under 3 seconds", () => {
  assert.equal(shortRetryMs(err(429, "2")), 2000);
  assert.equal(shortRetryMs(err(429, "2.9")), 2900);
  assert.equal(shortRetryMs(err(429, "3")), undefined);
  assert.equal(shortRetryMs(err(429, "6")), undefined);
  assert.equal(shortRetryMs(err(429)), undefined);
  assert.equal(shortRetryMs(err(503, "soon")), undefined);
  assert.equal(shortRetryMs(err(503, new Date(Date.now() - 5000).toUTCString())), 0);
  assert.equal(shortRetryMs(new Error("ECONNRESET")), undefined);
});
