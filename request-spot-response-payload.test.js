/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

// Loads src/lib/request-spot.ts with a recording stand-in for firebase/functions.
function loadRequestSpotClient() {
  const calls = [];
  const exports = {};
  const file = "src/lib/request-spot.ts";
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, {
    exports,
    console,
    require: (specifier) => {
      if (specifier === "firebase/functions") {
        return { httpsCallable: (_functions, name) => async (data) => { calls.push({ name, data }); return { data: { responseId: "r-1" } }; } };
      }
      if (specifier === "@/lib/firebase") return { functions: {} };
      throw new Error(`Unexpected dependency ${specifier}`);
    },
  }, { filename: file });
  return { ...exports, calls };
}

// Mirrors the respond page's sharedFields, including the keys the trusted callable stamps itself.
const pageSharedFields = {
  listingId: "demo-listing-01",
  submissionType: "respond_to_request",
  sourceType: "host_opportunity",
  sourcePage: "request-spot/respond",
  status: "new",
  reviewStage: "submitted",
  hostingReadiness: "Exploring potential",
  cityLocation: "Austin",
  stateRegion: "TX",
  matchCity: "austin",
  matchState: "TX",
  rvSpotsOffered: "1",
  rvSpotsCount: 1,
  spaceDescription: "Level gravel pad.",
  distanceToArea: "",
  timeFrame: "Not Sure Yet",
  stayLength: "Not Sure Yet",
  accessType: "Not Sure Yet",
  powerOption: "No Power",
  hasWater: false,
  hasSewer: false,
  hasWifi: false,
  allowsPets: true,
  fencedArea: false,
  extraNotes: "",
  fullName: "Demo Host One",
  email: "rvnb-demo-host-01@example.test",
  phone: "555-0202",
  openToCall: false,
};

function serverResponseFields() {
  const source = readFileSync("functions/request-spot.js", "utf8");
  const block = source.match(/const RESPONSE_FIELDS = \[([\s\S]*?)\];/)[1];
  return [...block.matchAll(/"([a-zA-Z]+)"/g)].map((match) => match[1]);
}

test("linked host responses sent from the respond page contain only fields the trusted callable accepts", async () => {
  const { submitLinkedSpotResponse, linkedResponsePayload, calls } = loadRequestSpotClient();
  const allowed = new Set(serverResponseFields());
  const payload = JSON.parse(JSON.stringify(linkedResponsePayload(pageSharedFields)));
  const rejected = Object.keys(payload).filter((key) => !allowed.has(key));
  assert.deepEqual(rejected, [], "every key sent must be in functions/request-spot.js RESPONSE_FIELDS");
  for (const key of ["submissionType", "sourceType", "sourcePage", "status", "reviewStage"]) {
    assert.equal(key in payload, false, `${key} is stamped server-side and must not be sent`);
  }
  assert.equal(payload.listingId, "demo-listing-01");
  assert.equal(payload.rvSpotsCount, 1);
  assert.equal(payload.allowsPets, true);

  assert.equal(await submitLinkedSpotResponse("request-1", pageSharedFields), "r-1");
  assert.equal(calls[0].name, "submitLinkedSpotResponse");
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].data)), { requestId: "request-1", response: payload });
});
