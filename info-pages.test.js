/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");

const pages = ["about", "faq", "contact", "privacy", "terms"];

test("all approved informational pages exist and share navigation", () => {
  const shell = readFileSync("src/app/components/InfoPageShell.tsx", "utf8");
  for (const route of pages) {
    assert.ok(existsSync(`src/app/${route}/page.tsx`), `/${route} route exists`);
    assert.ok(shell.includes(`href: "/${route}"`), `/${route} appears in shared navigation`);
  }
  assert.match(readFileSync("src/app/page.tsx", "utf8"), /href="\/privacy"/);
  assert.match(readFileSync("src/app/page.tsx", "utf8"), /href="\/terms"/);
});

test("support and legal pages do not invent contact details or finalized policies", () => {
  const contact = readFileSync("src/app/contact/page.tsx", "utf8");
  const privacy = readFileSync("src/app/privacy/page.tsx", "utf8");
  const terms = readFileSync("src/app/terms/page.tsx", "utf8");
  assert.match(contact, /have not been verified or approved/);
  assert.doesNotMatch(contact, /mailto:|tel:/);
  assert.match(privacy, /not a completed privacy policy/);
  assert.match(terms, /not an agreement/);
  assert.match(terms, /No payment, refund, fee/);
});
