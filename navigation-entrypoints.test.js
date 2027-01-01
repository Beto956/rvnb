/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const jsx = require("react/jsx-runtime");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, dependencies = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText, {
    exports, console, URLSearchParams,
    require: name => {
      if (name in dependencies) return dependencies[name];
      if (name === "react") return React;
      if (name === "react/jsx-runtime") return jsx;
      if (name === "next/link") return "a";
      if (name.endsWith(".module.css")) return {};
      throw new Error(`Unexpected dependency ${name}`);
    },
  }, { filename: file });
  return exports;
}
function render(Component, props = {}) {
  return renderToStaticMarkup(React.createElement(Component, props));
}

test("homepage keeps boxed hero options without duplicate small buttons", () => {
  const dependencies = {
    "next/image": "img",
    "./components/homequicksearchbar": () => React.createElement("form", { "aria-label": "Quick Search fixture" }),
    "./components/featuredlistingspreview": () => null,
    "./components/ecosystemnav": load("src/app/components/ecosystemnav.tsx").default,
    "./components/HostGrowthIntro": load("src/app/components/HostGrowthIntro.tsx").default,
  };
  for (const signedIn of [false, true]) {
    dependencies["./components/authnav"] = load("src/app/components/authnav.tsx", {
      "next/navigation": { usePathname: () => "/", useRouter: () => ({}) },
      "@/lib/auth-context": { useAuth: () => ({ user: signedIn ? { uid: "demo-user" } : null, loading: false }) },
      "@/lib/use-is-owner": { useIsOwner: () => ({ isOwner: false, loading: false, error: "", retry: () => {}, refreshClaim: () => {} }) },
      "./NotificationCenter": () => null,
    }).default;
    const html = render(load("src/app/page.tsx", dependencies).default);
    const hero = html.slice(html.indexOf('aria-labelledby="home-hero-title"'), html.indexOf("</section>"));
    const actions = [...hero.matchAll(/<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)];
    assert.deepEqual(actions.map(match => match[1]), ["/search", "/request-spot", "/host"]);
    for (const [index, title] of ["Find a stay", "Request a spot", "List a property"].entries()) {
      assert.ok(actions[index][2].includes(title));
    }
    assert.match(hero, /Choose your next step/);
    assert.match(hero, /RVNB quick paths/);
    assert.doesNotMatch(hero, /Primary RVNB actions/);
    assert.match(hero, /Find your next RV stay\. Share a place for someone else&#x27;s\./);
    for (const route of ["/requests", "/listings", "/unique-stays", "/host-growth", "/transport", "/insurance", "/community",
      ...(signedIn ? ["/account/requests", "/account", "/host"] : ["/login", "/signup"])]) {
      assert.ok(html.includes(`href="${route}"`), route);
    }
    assert.match(html, /View all listings/);
    assert.match(html, /Start using RVNB/);
  }
  const css = readFileSync("src/app/page.module.css", "utf8");
  assert.match(css, /\.heroCopy\s*\{\s*max-width: 760px;/);
  assert.match(css, /\.journeyCard:focus-visible/);
});

test("Quick Search retains selected parameters rather than becoming redundant plain navigation", () => {
  let values = ["Any", "", "Any"], slot = 0, route;
  const QuickSearch = load("src/app/components/homequicksearchbar.tsx", {
    react: {
      ...React, useMemo: callback => callback(),
      useState: () => { const index = slot++; return [values[index], value => { values[index] = value; }]; },
    },
    "next/navigation": { useRouter: () => ({ push: path => { route = path; } }) },
  }).default;
  const tree = () => { slot = 0; return QuickSearch(); };
  function find(node, predicate) {
    if (!node || typeof node !== "object") return undefined;
    if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
    return predicate(node) ? node : find(node.props?.children, predicate);
  }
  let form = tree();
  form.props.onSubmit({ preventDefault() {} }); assert.equal(route, "/search");
  find(form, node => node.props.id === "qs-state").props.onChange({ target: { value: "TX" } });
  find(form, node => node.props.id === "qs-maxprice").props.onChange({ target: { value: "$60" } });
  find(form, node => node.props.id === "qs-hookups").props.onChange({ target: { value: "Full" } });
  form = tree(); form.props.onSubmit({ preventDefault() {} });
  assert.equal(route, "/search?state=TX&maxPrice=60&hookups=Full");
});

test("featured loading failure relies on its adjacent section listing link without duplicating it", () => {
  const preview = readFileSync("src/app/components/featuredlistingspreview.tsx", "utf8");
  const error = preview.slice(preview.indexOf('if (state.status === "error")'), preview.indexOf("if (state.items.length === 0)"));
  assert.match(error, /Couldn’t load featured listings/);
  assert.doesNotMatch(error, /<Link/);
  assert.match(preview, /href=\{`\/listings\/\$\{encodeURIComponent\(listing\.id\)\}`\}/);
  assert.match(preview, /Create the first listing/);
});

test("homepage keeps a single Unique Stays entry in the hub, without the duplicate lower panel", () => {
  const Hub = load("src/app/components/ecosystemnav.tsx").default;
  // The upper hub card is the retained Unique Stays entry.
  assert.match(render(Hub), /href="\/unique-stays"/);
  const home = readFileSync("src/app/page.tsx", "utf8");
  // The duplicate "Your getaway. Already here." panel below featured listings is removed.
  assert.ok(!home.includes("UniqueStaysIntro"), "homepage must not render the duplicate UniqueStaysIntro panel");
  assert.ok(!require("node:fs").existsSync("src/app/components/UniqueStaysIntro.tsx"), "UniqueStaysIntro component should be removed");
});

test("homepage Hub replaces its presentation with two stays and three truthful resource links", () => {
  const Hub = load("src/app/components/ecosystemnav.tsx").default;
  const html = render(Hub);
  const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.deepEqual(links.map(match => match[1]), ["/listings", "/unique-stays", "/transport", "/insurance", "/community"]);
  assert.equal((html.match(/<nav\b/g) || []).length, 1);
  assert.equal((html.match(/<h2\b/g) || []).length, 1);
  assert.match(html, /Find your stay\. Explore what&#x27;s next\./);
  assert.match(links[0][2], /Bring your RV/);
  assert.match(links[0][2], /Browse all stays/);
  assert.match(links[0][2], /RV spaces and other stays/);
  assert.match(links[2][2], /requests and provider interest/);
  assert.match(links[3][2], /early-access interest/);
  assert.doesNotMatch(html, /<button|<a[^>]*>(?:(?!<\/a>)[\s\S])*<a|Get a quote|Book transport/);
  const home = readFileSync("src/app/page.tsx", "utf8");
  assert.equal((home.match(/<EcosystemNav\s*\/>/g) || []).length, 1);
  assert.ok(home.indexOf("<HomeQuickSearchBar") < home.indexOf("<EcosystemNav"));
  assert.ok(home.indexOf("<EcosystemNav") < home.indexOf("<FeaturedListingsPreview"));
});

test("signed-out and signed-in Search navigation retain Unique Stays and existing account destinations", () => {
  const search = readFileSync("src/app/search/page.tsx", "utf8");
  const nav = search.slice(search.indexOf('<nav className={styles.nav}'), search.indexOf("</nav>") + 6);
  assert.match(nav, /href="\/unique-stays"/);
  assert.match(nav, /href="\/search"/);
  assert.match(nav, /href="\/listings"/);
  assert.match(nav, /<AuthNav/);
  for (const signedIn of [false, true]) {
    const AuthNav = load("src/app/components/authnav.tsx", {
      "next/navigation": { usePathname: () => "/search", useRouter: () => ({}) },
      "@/lib/auth-context": { useAuth: () => ({ user: signedIn ? { uid: "demo-user" } : null, loading: false, logout: async () => {} }) },
      "@/lib/use-is-owner": { useIsOwner: () => ({ isOwner: false, loading: false, error: "", retry: () => {}, refreshClaim: () => {} }) },
      "./NotificationCenter": () => null,
    }).default;
    const html = render(AuthNav);
    for (const href of signedIn ? ["/account", "/account/requests", "/host"] : ["/login", "/signup"]) {
      assert.ok(html.includes(`href="${href}"`), href);
    }
    // Owner Dashboard stays hidden without a verified owner claim.
    assert.ok(!html.includes('href="/owner"'), "owner link must be hidden without the claim");
  }
  // Verified owner claim reveals the Owner Dashboard entry.
  const OwnerNav = load("src/app/components/authnav.tsx", {
    "next/navigation": { usePathname: () => "/search", useRouter: () => ({}) },
    "@/lib/auth-context": { useAuth: () => ({ user: { uid: "demo-owner" }, loading: false, logout: async () => {} }) },
    "@/lib/use-is-owner": { useIsOwner: () => ({ isOwner: true, loading: false, error: "", retry: () => {}, refreshClaim: () => {} }) },
    "./NotificationCenter": () => null,
  }).default;
  assert.ok(render(OwnerNav).includes('href="/owner"'), "owner link must appear with the claim");
});

test("dashboard accommodation entry reuses the authorized form without unsupported query parameters", () => {
  const Panel = load("src/app/components/HostListingsPanel.tsx", { "./ListingPhoto": () => null }).default;
  const html = render(Panel, { listings: [], loading: false, error: "" });
  assert.match(html, /href="\/host\/listings\/new"><span[^>]*>[\s\S]*?Add a space or accommodation/);
  assert.match(html, /RV spaces, host-provided RVs, mobile homes, and cabins\./);
  assert.doesNotMatch(html, /\/host\/listings\/new\?/);
  const create = readFileSync("src/app/host/listings/new/page.tsx", "utf8");
  assert.match(create, /<HostGuard>/);
  assert.match(create, /<HostListingForm/);
  const form = readFileSync("src/app/components/HostListingForm.tsx", "utf8");
  assert.match(form, /id="listing-offering-type"/);
  assert.match(form, /Object\.entries\(LISTING_TYPES\)/);
  const types = load("src/lib/listing-types.ts");
  for (const offering of ["rv_space", "host_rv", "mobile_home", "cabin"]) assert.ok(types.LISTING_TYPES[offering]);
});

test("account owner shortcut keeps its own row clear of the stats cards", () => {
  const page = readFileSync("src/app/account/page.tsx", "utf8");
  // Shortcut stays owner-gated and renders before the stats row.
  assert.match(page, /\{isOwner && \(/);
  const shortcutIndex = page.indexOf("styles.ownerShortcut");
  const statsIndex = page.indexOf("<AccountStatsRow");
  assert.ok(shortcutIndex !== -1 && statsIndex !== -1 && shortcutIndex < statsIndex);

  const css = readFileSync("src/app/account/account.module.css", "utf8");
  // Wide layouts: the shortcut takes over the -48px banner-overlap slot with
  // clear spacing below, and the stats grid must not pull up into it.
  assert.match(css, /\.ownerShortcut\s*\{[^}]*margin:\s*-48px 0 18px/);
  assert.match(css, /@media \(min-width: 1101px\) \{\s*\.container:has\(> \.ownerShortcut\) > \.statsGrid \{\s*margin-top: 0;/);
  // Narrow layouts drop the overlap entirely.
  const narrow = css.slice(css.indexOf("@media (max-width: 1100px)"));
  assert.match(narrow, /\.ownerShortcut\s*\{\s*margin-top: 0;/);
});

test("traveler trips distinguish estimates, unresolved charges, and refundable deposits", () => {
  const listingTypes = load("src/lib/listing-types.ts");
  const Panel = load("src/app/account/components/AccountTripsPanel.tsx", {
    "@/lib/listing-types": listingTypes,
    "@/lib/format": {
      formatUsdFromCents: (cents) => Number.isSafeInteger(cents) ? `$${(cents / 100).toFixed(2)}` : "N/A",
    },
    "./BookingAccessInstructions": () => null,
  }).default;
  const trip = {
    listingType: "host_rv", guestCount: 2, id: "booking-1", listingId: "listing-1",
    listingTitle: "Demo RV space", destination: "Austin, TX", checkInLabel: "Jan 1",
    checkOutLabel: "Jan 3", nights: 2, estimatedTotalCents: 12345,
    estimateStatus: "variable_charges_excluded", refundableDepositCents: 5000,
    bookingStatus: "approved", classification: "upcoming", reviewed: false,
  };
  const html = render(Panel, {
    loading: false, error: "", trips: [trip, { ...trip, id: "booking-2",
      estimatedTotalCents: null, estimateStatus: "host_confirmation_required",
      refundableDepositCents: null }], cancellingId: "", actionMessage: "", onCancel: () => {},
  });
  assert.match(html, /Known charges estimate: \$123\.45 \(not a final quote\)/);
  assert.match(html, /Refundable deposit, separate from the estimate: \$50\.00/);
  assert.match(html, /Variable charges are not included; confirm them with the host/);
  assert.match(html, /Complete pricing estimate requires host confirmation/);
  assert.doesNotMatch(html, /\$0\.00/);
});

test("public map coordinates are coarse and never expose an exact grid-aligned pin", () => {
  const { approximatePublicCoordinates } = load("src/lib/location-privacy.ts");
  const approximate = approximatePublicCoordinates(30.2672, -97.7431);
  assert.equal(approximate.lat, 30.27);
  assert.equal(approximate.lng, -97.74);

  const aligned = approximatePublicCoordinates(30, -97);
  assert.equal(aligned.lat, 30.01);
  assert.equal(aligned.lng, -96.99);
  assert.notEqual(aligned.lat, 30);
  assert.notEqual(aligned.lng, -97);

  assert.equal(approximatePublicCoordinates(91, 0), null);
  assert.equal(approximatePublicCoordinates(0, -181), null);
});

test("private arrival instructions are never requested or rendered for non-approved trips", () => {
  const access = load("src/app/account/components/BookingAccessInstructions.tsx", {
    "@/lib/auth-context": { useAuth: () => ({ user: { uid: "traveler-1" } }) },
    "@/lib/firebase": { db: {} },
    "firebase/firestore": { doc: () => ({}), getDoc: () => { throw new Error("must not fetch"); } },
  }).default;
  for (const status of ["pending", "declined", "cancelled"]) {
    const html = render(access, { bookingId: "booking-1", status });
    assert.equal(html, "");
  }
});
