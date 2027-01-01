/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function renderHarness(filePath, dependencies) {
  const slots = [];
  let hookIndex = 0;
  const react = {
    useMemo: (callback) => callback(),
    useState(initial) {
      const slot = hookIndex++;
      if (!(slot in slots)) slots[slot] = typeof initial === "function" ? initial() : initial;
      return [
        slots[slot],
        (next) => {
          slots[slot] = typeof next === "function" ? next(slots[slot]) : next;
        },
      ];
    },
  };
  const modules = {
    react,
    "react/jsx-runtime": {
      jsx: (type, props) => ({ type, props: props || {} }),
      jsxs: (type, props) => ({ type, props: props || {} }),
    },
    "next/link": (props) => ({ type: "a", props }),
    "@/lib/listing-types": { listingTypeLabel: (value) => value || "RV space" },
    "@/lib/format": {
      formatUsdFromCents: (cents) => Number.isSafeInteger(cents) ? `$${(cents / 100).toFixed(2)} ` : "N/A",
      formatUsdFromDollars: (amount) => typeof amount === "number" ? `$${amount.toFixed(2)} ` : "N/A",
    },
    ...dependencies,
  };
  const styles = new Proxy({}, { get: (_target, key) => String(key) });
  const exports = {};
  const filename = path.resolve(filePath);
  const source = readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require: (specifier) => {
      if (specifier.includes(".module.css")) return styles;
      if (Object.prototype.hasOwnProperty.call(modules, specifier)) return modules[specifier];
      throw new Error(`Unexpected dependency ${specifier} in ${filePath}`);
    },
  }, { filename });

  return {
    component: exports.default,
    render(props) {
      hookIndex = 0;
      return exports.default(props);
    },
  };
}

function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((child) => walk(child, visit));
    return;
  }
  if ("type" in node && "props" in node) visit(node);
  walk(node.props?.children, visit);
}

function findButtons(tree, predicate = () => true) {
  const found = [];
  walk(tree, (node) => {
    if (node.type === "button" && predicate(node)) found.push(node);
  });
  return found;
}

const trip = (id, classification) => ({
  id,
  listingId: "listing-1",
  listingTitle: "Site One",
  destination: "Austin, TX",
  checkInLabel: "Jan 1, 2099",
  checkOutLabel: "Jan 3, 2099",
  nights: 2,
  classification,
  reviewed: false,
});

test("traveler can invoke cancellation for pending and approved trips only", () => {
  const harness = renderHarness("src/app/account/components/AccountTripsPanel.tsx", {
    "../accountUtils": {},
    "./BookingAccessInstructions": () => null,
  });
  const cancelledIds = [];
  const props = {
    loading: false,
    error: "",
    trips: [trip("approved-1", "upcoming"), trip("done-1", "completed")],
    cancellingId: "approved-1",
    actionMessage: "",
    onCancel: (id) => cancelledIds.push(id),
  };

  let tree = harness.render(props);
  let cancelButton = findButtons(tree).find((button) => button.props.children === "Cancelling…");
  assert.ok(cancelButton);
  assert.equal(cancelButton.props.disabled, true);

  props.trips = [trip("pending-1", "pending")];
  const pendingTab = findButtons(tree).find((button) => String(button.props.children).startsWith("Pending"));
  pendingTab.props.onClick();
  tree = harness.render({ ...props, cancellingId: "" });
  cancelButton = findButtons(tree).find((button) => button.props.children === "Cancel");
  assert.ok(cancelButton);
  cancelButton.props.onClick();
  assert.deepEqual(cancelledIds, ["pending-1"]);

  props.trips = [trip("approved-1", "upcoming"), trip("done-1", "completed")];
  props.cancellingId = "";
  const upcomingTab = findButtons(tree).find((button) => String(button.props.children).startsWith("Upcoming"));
  upcomingTab.props.onClick();
  tree = harness.render(props);
  cancelButton = findButtons(tree).find((button) => button.props.children === "Cancel");
  assert.ok(cancelButton);
  cancelButton.props.onClick();
  assert.deepEqual(cancelledIds, ["pending-1", "approved-1"]);
  assert.equal(findButtons(tree).some((button) => button.props.children === "Cancel" && button.props.disabled), false);
});

test("FD-001: a pending inquiry created from a Request a Spot offers explicit reopen and close choices", () => {
  const harness = renderHarness("src/app/account/components/AccountTripsPanel.tsx", {
    "../accountUtils": {},
    "./BookingAccessInstructions": () => null,
  });
  const calls = [];
  const props = {
    loading: false,
    error: "",
    trips: [{ ...trip("spot-1", "pending"), requestId: "request-9" }, trip("direct-1", "pending")],
    cancellingId: "",
    actionMessage: "",
    onCancel: (id, options) => calls.push([id, options]),
  };
  let tree = harness.render(props);
  const pendingTab = findButtons(tree).find((button) => String(button.props.children).startsWith("Pending"));
  pendingTab.props.onClick();
  tree = harness.render(props);
  const reopen = findButtons(tree).find((button) => button.props.children === "Cancel and reopen request");
  const close = findButtons(tree).find((button) => button.props.children === "Cancel and close request");
  const plain = findButtons(tree).filter((button) => button.props.children === "Cancel");
  assert.ok(reopen && close, "request-linked inquiries expose both choices");
  assert.equal(plain.length, 1, "direct inquiries keep the single cancel action");
  reopen.props.onClick();
  close.props.onClick();
  plain[0].props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["spot-1", { reopenRequest: true }],
    ["spot-1", { reopenRequest: false }],
    ["direct-1", null],
  ]);
});

test("host can cancel approved stays but not pending inquiries from the cancellation action", () => {
  const harness = renderHarness("src/app/components/HostBookingRequestsPanel.tsx");
  const cancelledIds = [];
  const booking = (id, status) => ({
    id,
    listingTitle: "Site One",
    guestLabel: "Traveler",
    checkInLabel: "Jan 1, 2099",
    checkOutLabel: "Jan 3, 2099",
    nights: 2,
    estimatedTotal: null,
    status,
    note: "",
  });
  const props = {
    bookings: [booking("pending-1", "pending"), booking("approved-1", "approved")],
    loading: false,
    error: "",
    updatingId: "approved-1",
    onApprove: () => {},
    onDecline: () => {},
    onCancel: (id) => cancelledIds.push(id),
  };
  const tree = harness.render(props);
  const cancelButton = findButtons(tree).find((button) => button.props.children === "Updating…");
  assert.ok(cancelButton);
  assert.equal(cancelButton.props.disabled, true);
  cancelButton.props.onClick();
  assert.deepEqual(cancelledIds, ["approved-1"]);
  assert.equal(findButtons(tree).some((button) => button.props.children === "Cancel approved stay"), false);
});
