import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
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
  assert.match(shared, /billingIsEnabled\(Deno\.env\.get\("PAYWALL_ENABLED"\)\)/);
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
  assert.match(html, /<label class="payment-method-card is-disabled"[^>]*>[\s\S]*?value="mobile-money" disabled[\s\S]*?Mobile Money \(M-Pesa \/ Airtel\)[\s\S]*?Coming soon/);
  assert.match(html, /<label class="payment-method-card is-disabled"[^>]*>[\s\S]*?value="card" disabled[\s\S]*?Credit or Debit Card[\s\S]*?Coming soon/);
  assert.match(html, /does not renew automatically/);
  assert.match(html, /for legal review/);
});

test("mobile money and cards are disabled and only USDT can reach order creation", () => {
  const html = read("pricing.html");
  assert.match(html, /value="mobile-money" disabled/);
  assert.match(html, /value="card" disabled/);
  assert.match(html, /value="usdt-trc20" checked/);
  assert.match(html, /Proceed to Secure Payment/);
  assert.doesNotMatch(html, /type="tel"|name="phone"/i);
  const ui = read("js/billing.js");
  assert.match(ui, /selectedPaymentMethod !== "usdt-trc20"/);
  assert.match(read("supabase/functions/create-order/index.ts"), /body\.paymentMethod !== "usdt-trc20"/);
});

test("QR generation is local, test mode is localhost-only, and no exchange branding is shown", () => {
  const html = read("pricing.html");
  const ui = read("js/billing.js");
  const config = read("js/billing-config.js");
  assert.match(html, /js\/vendor\/qrcode\.js/);
  assert.doesNotMatch(html, /cdn|https?:\/\//i);
  assert.match(read("js/vendor/qrcode.js"), /qr\.addData\(String\(text\)\)/);
  assert.match(html, /TEST MODE — no real payment/);
  assert.match(ui, /\["localhost", "127\.0\.0\.1", "\[::1\]"\]/);
  assert.match(ui, /if \(localTestMode\(\)\) return mockRequest/);
  assert.doesNotMatch(html, /Binance|Bybit|assets\/binance-logo\.png/i);
  assert.doesNotMatch(config, /anon-key-value|service-role-key-value/i);
  assert.match(read(".gitignore"), /js\/billing-local-override\.js/);
  assert.match(read("js/billing-local-override.example.js"), /TEST ONLY - NOT A WALLET/);
  assert.match(html, /Payments are sent directly on the Tron network\. We never ask for your wallet's private keys or seed phrase\./);
});

test("vendored QR renderer draws a local canvas from the raw address string", async () => {
  const source = read("js/vendor/qrcode.js");
  const window = {};
  vm.runInNewContext(source, { window, Promise });
  const rectangles = [];
  const context = { fillRect: (...args) => rectangles.push(args), fillStyle: "" };
  const canvas = { width: 0, height: 0, getContext: () => context };
  const address = "TEST ONLY - NOT A WALLET";
  await window.IEAQRCode.toCanvas(canvas, address, { width: 240, margin: 2 });
  assert.equal(canvas.width, 240);
  assert.equal(canvas.height, 240);
  assert.ok(rectangles.length > 100);
  assert.match(source, /qr\.addData\(String\(text\)\)/);
});

test("billing points to the existing Supabase project and server validates payment address", () => {
  assert.match(read("supabase/config.toml"), /\[remotes\.production\][\s\S]*project_id = "itnxilvehaeokxvauujk"/);
  assert.match(read("js/billing-config.js"), /https:\/\/itnxilvehaeokxvauujk\.supabase\.co/);
  assert.match(read("supabase/functions/billing-config/index.ts"), /isValidTronAddress\(paymentAddress\)/);
  assert.match(read("supabase/.env.example"), /^PAYWALL_ENABLED=false$/m);
});

test("payment screen includes exact network and amount warnings plus restore, TXID and private download routes", () => {
  const html = read("pricing.html");
  assert.match(html, /Tron \(TRC20\)/i);
  assert.match(html, /Send only USDT on the Tron \(TRC20\) network/);
  assert.match(html, /Send the exact amount shown/);
  assert.match(html, /Other networks or tokens are lost permanently/);
  assert.match(html, /Do not send NFTs/);
  assert.match(html, /Already subscribed\? Restore access/);
  assert.match(html, /Transaction ID \(TXID\)/);
  assert.match(html, /Verify payment/);
  assert.match(html, /Check the first and last 6 characters match your wallet/);
  const downloader = read("supabase/functions/get-download/index.ts");
  assert.match(downloader, /findSubscription/);
  assert.match(downloader, /record_download/);
  assert.match(downloader, /expiresIn: 300/);
});
