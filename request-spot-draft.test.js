/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

const loaded = {};
const compiled = ts.transpileModule(readFileSync("src/lib/request-spot-draft.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
vm.runInNewContext(compiled, { exports: loaded }, { filename: "src/lib/request-spot-draft.ts" });
const draft = loaded;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("legacy numeric lengths and custom RV preferences survive an untouched save round-trip", () => {
  const original = {
    rigType: "Fifth wheel",
    rigLength: 37,
    hookupsPreference: "30A, water and sewer",
    pullThroughPreference: "Back-in only",
    laundryNeed: "On-site coin laundry",
    petsTraveling: "Yes",
  };
  const current = {
    rigType: draft.readDraftSelection(original.rigType, "5th Wheel"),
    rigLength: draft.readDraftText(original.rigLength),
    hookupsPreference: draft.readDraftSelection(original.hookupsPreference, "Any"),
    pullThroughPreference: draft.readDraftSelection(original.pullThroughPreference, "Any"),
    laundryNeed: draft.readDraftSelection(original.laundryNeed, "Any"),
    petsTraveling: false,
  };
  const saved = draft.mergeUneditedRvProfile(original, current, new Set());

  assert.equal(current.rigLength, "37");
  assert.deepEqual(plain(saved), original);
  assert.deepEqual(plain(draft.optionsWithStoredValue(["Any", "Full Hookups"], current.hookupsPreference)), [
    "30A, water and sewer",
    "Any",
    "Full Hookups",
  ]);
});

test("current-format RV records retain their supported values without duplicate legacy options", () => {
  const profile = {
    rigType: "Travel Trailer",
    rigLength: "35",
    hookupsPreference: "Full Hookups",
    pullThroughPreference: "Preferred",
    laundryNeed: "Required",
    petsTraveling: false,
  };
  const saved = draft.mergeUneditedRvProfile(profile, profile, new Set());
  assert.deepEqual(plain(saved), profile);
  assert.deepEqual(plain(draft.optionsWithStoredValue(["Any", "Full Hookups"], "Full Hookups")), [
    "Any",
    "Full Hookups",
  ]);
});

test("editing one RV field preserves the other legacy values across repeated saves", () => {
  const original = {
    rigType: "Class B",
    rigLength: 31,
    hookupsPreference: "Legacy custom hookup",
    pullThroughPreference: "Preferred",
    laundryNeed: "No",
    petsTraveling: true,
  };
  const firstSave = draft.mergeUneditedRvProfile(original, {
    rigType: "Class B",
    rigLength: "31",
    hookupsPreference: "Full Hookups",
    pullThroughPreference: "Preferred",
    laundryNeed: "No",
    petsTraveling: true,
  }, new Set(["hookupsPreference"]));
  assert.deepEqual(plain(firstSave), {
    ...original,
    hookupsPreference: "Full Hookups",
  });

  const secondSave = draft.mergeUneditedRvProfile(firstSave, {
    rigType: "Class B",
    rigLength: "31",
    hookupsPreference: "Full Hookups",
    pullThroughPreference: "Preferred",
    laundryNeed: "No",
    petsTraveling: false,
  }, new Set(["petsTraveling"]));
  assert.deepEqual(plain(secondSave), {
    ...firstSave,
    petsTraveling: false,
  });
});

test("multiple RV profiles retain per-profile custom values and numeric lengths", () => {
  const profiles = [
    { rigType: "Travel trailer", rigLength: 29, hookupsPreference: "Water only" },
    { rigType: "Toy hauler", rigLength: "40", laundryNeed: "Laundry provided" },
  ];
  const saved = profiles.map((profile) => draft.mergeUneditedRvProfile(profile, {
    ...profile,
    rigLength: draft.readDraftText(profile.rigLength),
  }, new Set()));
  assert.deepEqual(plain(saved), profiles);
});

test("Request a Spot validation reports required, date, and field-cap errors by field", () => {
  const valid = {
    locationText: "Austin",
    stateCode: "TX",
    arrivalDate: "2027-01-03",
    departureDate: "2027-01-06",
    employerName: "RVNB",
    teamName: "Crew A",
    teamLocation: "Austin jobsite",
    representativeRole: "Coordinator",
    notes: "Needs full hookups",
    workersCount: "4",
    rigsCount: "3",
    spotsNeeded: "3",
    showWorkFields: true,
    showEmployerFields: true,
  };
  assert.deepEqual(plain(draft.validateRequestDraftInputs(valid)), {});

  const invalid = draft.validateRequestDraftInputs({
    ...valid,
    locationText: "x".repeat(81),
    stateCode: "Texas",
    arrivalDate: "2027-02-30",
    departureDate: "2027-01-02",
    employerName: "",
    teamName: "x".repeat(101),
    teamLocation: "",
    representativeRole: "",
    notes: "x".repeat(501),
  });
  assert.equal(invalid.locationText, "Location must be 80 characters or fewer.");
  assert.ok(invalid.stateCode);
  assert.ok(invalid.arrivalDate);
  assert.ok(invalid.employerName);
  assert.ok(invalid.teamName);
  assert.ok(invalid.teamLocation);
  assert.ok(invalid.representativeRole);
  assert.ok(invalid.notes);
});
