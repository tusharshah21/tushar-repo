import assert from "node:assert/strict";
import test from "node:test";

import { projects } from "../../data/index.ts";
import { TECH_NAMES } from "./tech-names.ts";

test("every project icon has a technology name", () => {
  for (const { title, iconLists } of projects)
    for (const icon of iconLists) assert.ok(TECH_NAMES[icon], `${title}: ${icon}`);
});
