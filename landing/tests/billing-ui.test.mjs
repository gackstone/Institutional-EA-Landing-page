import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("pricing lists subscription packages and directs customers to registration", () => {
  const html = read("pricing.html");
  assert.match(html, /Monthly package/);
  assert.match(html, /\$50 <span>USD<\/span>/);
  assert.match(html, /value="monthly" checked/);
  assert.match(html, /Annual package/);
  assert.match(html, /\$300 <span>USD<\/span>/);
  assert.match(html, /365 days of access/);
  assert.match(html, /value="annual"(?![^>]*disabled)/);
  const packages = html.split("<fieldset class=\"billing-methods\"")[0];
  assert.doesNotMatch(packages, /AVAILABLE|COMING SOON/);
  assert.match(html, /30 days of access/);
  assert.match(html, /https:\/\/portal\.arcadefx\.live\/register/);
  assert.doesNotMatch(html, /Admin verification required/);
  assert.doesNotMatch(html, /instant TXID verify|id="create-order-form"|js\/billing\.js|js\/billing-config\.js/);
});

test("mobile money and card remain Coming soon while Binance USDT TRC20 is available", () => {
  const html = read("pricing.html");
  assert.match(html, /Mobile Money \(M-Pesa \/ Airtel\)/);
  assert.match(html, /PayHero integration coming soon/);
  assert.match(html, /Credit or Debit Card<\/strong><small>Visa, Mastercard, Verve via 3D Secure\.<\/small>[\s\S]*?COMING SOON/);
  assert.match(html, /Binance USDT \(TRC20\)/);
  assert.match(html, /value="usdt-trc20" checked/);
  assert.match(html, /AVAILABLE/);
});

test("retired billing endpoints reject legacy order and gateway requests", () => {
  for (const name of ["create-order", "check-payment", "create-mobile-order", "payhero-callback", "payhero-status", "billing-config"]) {
    assert.match(read(`supabase/functions/${name}/index.ts`), /retiredCheckout/);
  }
  assert.match(read("supabase/functions/_shared/retired-checkout.ts"), /status: 410/);
});

test("all public platform installer links route to registration", () => {
  assert.match(read("index.html"), /js\/registration\.js/);
  assert.match(read("js/registration.js"), /https:\/\/portal\.arcadefx\.live\/register/);
  assert.match(read("js/main.js"), /setAttribute\("href", REGISTRATION_URL\)/);
  assert.doesNotMatch(read("js/main.js"), /setAttribute\("download", entry\.name\)/);
  assert.match(read("pricing.html"), /js\/navigation\.js/);
});
