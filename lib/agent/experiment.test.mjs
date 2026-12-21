import assert from "node:assert/strict";
import test from "node:test";

import { devOverrides } from "./experiment.ts";

const vars = { AGENT_FORCE_PROVIDER: "unoq", AGENT_DEADLINE_MS: "600000" };

test("ignored outside development", () => {
  for (const NODE_ENV of ["production", "test", undefined]) {
    assert.deepEqual(devOverrides({ ...vars, NODE_ENV }), {});
  }
});

test("applies in development", () => {
  assert.deepEqual(devOverrides({ ...vars, NODE_ENV: "development" }), {
    forceProvider: "unoq",
    deadlineMs: 600000,
  });
  assert.deepEqual(devOverrides({ NODE_ENV: "development" }), {
    forceProvider: undefined,
    deadlineMs: undefined,
  });
});
