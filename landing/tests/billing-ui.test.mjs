import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("all Windows entry points carry the same guarded platform identifier", () => {
  const html = read("index.html");
  const entries = [...html.matchAll(/data-link="windows"/g)];
  assert.ok(entries.length >= 4, `expected hero, navbar, FAQ, and footer Windows links; got ${entries.length}`);
  const billing = read("js/billing.js");
  assert.match(billing, /window\.IEABillingReady/);
  assert.match(billing, /get-download/);
  assert.match(billing, /window\.location\.href = "pricing\.html"/);
  assert.match(billing, /document\.addEventListener\("click", handleWindowsClick, true\)/);
  assert.match(billing, /if \(!data\.enabled\) \{\s*show\("#payments-closed"\);\s*return;\s*\}/);
  assert.doesNotMatch(billing, /if \(!data\.enabled\)[\s\S]{0,200}window\.location\.href = "pricing\.html"/);
});

test("paywall defaults off on the server and pricing cards collapse to one column on narrow screens", () => {
  const envExample = read("supabase/.env.example");
  const shared = read("supabase/functions/_shared/billing.ts");
  assert.match(envExample, /^PAYWALL_ENABLED=false$/m);
  assert.match(shared, /Deno\.env\.get\("PAYWALL_ENABLED"\) === "true"/);
  assert.match(read("css/billing.css"), /@media \(max-width: 600px\)[\s\S]*?\.billing-plans \{ grid-template-columns: 1fr; \}/);
});

test("default pricing view is noindex, hidden unless server enables it, and has disabled payment options", () => {
  const html = read("pricing.html");
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.match(html, /id="pricing-view" hidden/);
  assert.match(html, /Payments opening soon/);
  assert.match(html, /Monthly/);
  assert.match(html, /50 <span>USDT<\/span>/);
  assert.match(html, /300 <span>USDT<\/span>/);
  assert.match(html, /Save 300 USDT vs paying monthly \(50%\)/);
  assert.match(html, /<label[^>]*is-disabled[^>]*><input[^>]*value="mobile-money" disabled[^>]*><span>Mobile Money<\/span>/);
  assert.match(html, /<label[^>]*is-disabled[^>]*><input[^>]*value="card" disabled[^>]*><span>Card<\/span>/);
  assert.match(html, /does not renew automatically/);
  assert.match(html, /for legal review/);
});

test("payment screen includes exact network and amount warnings plus restore, TXID and private download routes", () => {
  const html = read("pricing.html");
  assert.match(html, /TRON \(TRC20\)/);
  assert.match(html, /Send USDT using TRC20 only/);
  assert.match(html, /Send the exact amount shown/);
  assert.match(html, /withdrawal fee/);
  assert.match(html, /wrong network or amount may be lost or delayed/i);
  assert.match(html, /Already subscribed\? Restore access/);
  assert.match(html, /Transaction ID \(optional\)/);
  const downloader = read("supabase/functions/get-download/index.ts");
  assert.match(downloader, /findSubscription/);
  assert.match(downloader, /record_download/);
  assert.match(downloader, /expiresIn: 300/);
});
