import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("pricing lists subscription packages and directs customers to the invoice portal", () => {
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
  assert.match(html, /https:\/\/portal\.arcadefx\.live\/account\/subscription\?plan=institutional-ea-pro-monthly&amp;payment_method=usdt-trc20/);
  assert.match(html, /Proceed to Secure Checkout/);
  assert.match(html, /js\/pricing-checkout\.js/);
  const checkoutScript = read("js/pricing-checkout.js");
  assert.match(checkoutScript, /https:\/\/portal\.arcadefx\.live/);
  assert.match(checkoutScript, /institutional-ea-pro-annual/);
  assert.match(checkoutScript, /payment_method/);
  assert.doesNotMatch(html, /Admin verification required/);
  assert.doesNotMatch(html, /instant TXID verify|id="create-order-form"|js\/billing\.js|js\/billing-config\.js/);
});

test("selected package routes to a fixed portal URL with only supported plan slugs", async () => {
  const vm = await import("node:vm");
  const script = read("js/pricing-checkout.js");
  const radios = [
    { value: "monthly", checked: true, listeners: {} },
    { value: "annual", checked: false, listeners: {} },
  ];
  const link = { href: "", listeners: {}, addEventListener(type, callback) { this.listeners[type] = callback; } };
  const status = { textContent: "" };
  const document = {
    getElementById(id) { return id === "secure-checkout-link" ? link : status; },
    querySelector(selector) { return radios.find((radio) => selector.includes(":checked") ? radio.checked : true) || null; },
    querySelectorAll() { return radios; },
  };
  for (const radio of radios) radio.addEventListener = function(type, callback) { this.listeners[type] = callback; };
  vm.runInNewContext(script, { document, URL });
  assert.equal(link.href, "https://portal.arcadefx.live/account/subscription?plan=institutional-ea-pro-monthly&payment_method=usdt-trc20");
  radios[0].checked = false;
  radios[1].checked = true;
  radios[1].listeners.change();
  assert.equal(link.href, "https://portal.arcadefx.live/account/subscription?plan=institutional-ea-pro-annual&payment_method=usdt-trc20");
  radios[1].value = "https://attacker.example/redirect";
  radios[1].listeners.change();
  assert.equal(link.href, "https://portal.arcadefx.live/account/subscription?plan=institutional-ea-pro-monthly&payment_method=usdt-trc20");
  link.listeners.click();
  assert.match(status.textContent, /Institutional EA portal/);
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
  const retiredCheckout = read("supabase/functions/_shared/retired-checkout.ts");
  assert.match(retiredCheckout, /status: 410/);
  assert.match(retiredCheckout, /https:\/\/portal\.arcadefx\.live\/account\/subscription/);
  assert.doesNotMatch(retiredCheckout, /https:\/\/arcadefx\.live\/account\/subscription/);
});

test("Windows installer links remain paywalled on the public landing page", () => {
  assert.match(read("index.html"), /window\.IEAPaywall = true/);
  assert.match(read("js/main.js"), /window\.IEAPaywall/);
  assert.match(read("pricing.html"), /js\/navigation\.js/);
});
