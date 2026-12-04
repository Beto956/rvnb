/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

const loaded = {};
vm.runInNewContext(ts.transpileModule(readFileSync("src/lib/rv-compatibility.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: loaded });

const confirmed = {
  rvTypesAllowed: ["Class A", "Travel trailer"],
  maxHeightFt: 13.5,
  maxWidthFt: 8.5,
  entranceClearanceFt: 12.5,
  roadSurface: "gravel",
  siteAccess: "both",
  stepFreeEntrance: "available",
  additionalParkingSpaces: 2,
  accessInstructions: "",
  turningLimitations: "Tight turn at the second gate.",
  restrictions: "No oversized commercial vehicles.",
};

test("unknown legacy compatibility remains unconfirmed and is not inferred as unlimited", () => {
  const legacy = loaded.normalizeRvCompatibility(null);
  assert.equal(legacy.maxHeightFt, null);
  assert.equal(legacy.maxWidthFt, null);
  assert.equal(legacy.entranceClearanceFt, null);
  assert.equal(legacy.stepFreeEntrance, "unknown");
  assert.deepEqual(Array.from(legacy.rvTypesAllowed), []);
  assert.equal(legacy.additionalParkingSpaces, null);
  assert.equal(loaded.matchesRvCompatibility(legacy, { rvType: "Class A", minHeightFt: 14 }), true);
});

test("search compatibility rejects known dimension/type/access conflicts and accepts unknowns for host confirmation", () => {
  assert.equal(loaded.matchesRvCompatibility(confirmed, {
    rvType: "Class A", minHeightFt: 13, minWidthFt: 8, minEntranceClearanceFt: 12,
    roadSurface: "gravel", siteAccess: "pull_through", additionalParkingSpaces: 2,
  }), true);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { rvType: "Class C" }), false);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { minHeightFt: 14 }), false);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { minWidthFt: 9 }), false);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { minEntranceClearanceFt: 13 }), false);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { siteAccess: "back_in" }), true);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { roadSurface: "dirt" }), false);
  assert.equal(loaded.matchesRvCompatibility(confirmed, { additionalParkingSpaces: 3 }), false);
});

test("compatibility validation enforces types, boundaries, and duplicate prevention", () => {
  assert.equal(loaded.validateRvCompatibility(confirmed), null);
  assert.equal(loaded.normalizeRvCompatibility(confirmed).turningLimitations, confirmed.turningLimitations);
  assert.equal(loaded.normalizeRvCompatibility(confirmed).stepFreeEntrance, "available");
  assert.equal(loaded.normalizeRvCompatibility({ ...confirmed, accessInstructions: "Secret gate code" }).accessInstructions, "");
  assert.ok(loaded.validateRvCompatibility({ ...confirmed, maxHeightFt: 31 }));
  assert.ok(loaded.validateRvCompatibility({ ...confirmed, rvTypesAllowed: ["Class A", "Class A"] }));
  assert.ok(loaded.validateRvCompatibility({ ...confirmed, accessInstructions: "Secret gate code" }));
  assert.ok(loaded.validateRvCompatibility({ ...confirmed, turningLimitations: "x".repeat(501) }));
  assert.ok(loaded.validateRvCompatibility({ ...confirmed, stepFreeEntrance: "maybe" }));
});
