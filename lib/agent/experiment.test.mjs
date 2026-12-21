import assert from "node:assert/strict";
import test from "node:test";

import { devOverrides, edgeMetadata } from "./experiment.ts";

const vars = {
  AGENT_FORCE_PROVIDER: "unoq",
  AGENT_DEADLINE_MS: "600000",
  AGENT_FIRST_STEP_TOOL_CHOICE: "required",
};

test("ignored outside development", () => {
  for (const NODE_ENV of ["production", "test", undefined]) {
    assert.deepEqual(devOverrides({ ...vars, NODE_ENV }), {});
  }
});

test("applies in development", () => {
  assert.deepEqual(devOverrides({ ...vars, NODE_ENV: "development" }), {
    forceProvider: "unoq",
    deadlineMs: 600000,
    firstStepToolChoice: "required",
  });
  assert.deepEqual(devOverrides({ NODE_ENV: "development" }), {
    forceProvider: undefined,
    deadlineMs: undefined,
    firstStepToolChoice: undefined,
  });
});

test("only accepts required as the first-step tool choice", () => {
  for (const value of ["auto", "none", "REQUIRED", ""]) {
    const dev = devOverrides({ NODE_ENV: "development", AGENT_FIRST_STEP_TOOL_CHOICE: value });
    assert.equal(dev.firstStepToolChoice, undefined);
  }
});

test("reads llama-server timings", () => {
  assert.deepEqual(
    edgeMetadata({ timings: { cache_n: 746, prompt_n: 20, prompt_ms: 2483.9, predicted_n: 47, predicted_ms: 11930.6 } }),
    { edge: { prompt_processed: 20, prompt_cached: 746, prompt_ms: 2483.9, generated: 47, generation_ms: 11930.6 } }
  );
  assert.deepEqual(edgeMetadata({ timings: { prompt_n: 5 } }), { edge: { prompt_processed: 5 } });
  assert.equal(edgeMetadata({ choices: [] }), undefined);
  assert.equal(edgeMetadata(null), undefined);
});
