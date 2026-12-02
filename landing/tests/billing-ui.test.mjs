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

test("billing waits for server config and pricing cards collapse on narrow screens", () => {
  const envExample = read("supabase/.env.example");
  const shared = read("supabase/functions/_shared/billing.ts");
  assert.match(envExample, /^PAYHERO_BASIC_AUTH=Basic replace-with-payhero-basic-auth-token$/m);
  assert.match(envExample, /^PRICE_KES_MONTHLY=replace-with-monthly-kes-price$/m);
  assert.match(shared, /PAYHERO_BASIC_AUTH/);
  assert.match(shared, /PRICE_KES_ANNUAL/);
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
  assert.match(html, /<label class="payment-method-card">[\s\S]*?value="mobile-money"[\s\S]*?<strong>M-Pesa<\/strong>/);
  assert.match(html, /<label class="payment-method-card is-disabled"[^>]*>[\s\S]*?value="card" disabled[\s\S]*?Credit or Debit Card[\s\S]*?Coming soon/);
  assert.match(html, /does not renew automatically/);
  assert.match(html, /for legal review/);
});

test("M-Pesa and USDT are available while cards remain disabled", () => {
  const html = read("pricing.html");
  assert.match(html, /value="mobile-money"/);
  assert.match(html, /value="card" disabled/);
  assert.match(html, /value="usdt-trc20" checked/);
  assert.match(html, /Proceed to Secure Payment/);
  const ui = read("js/billing.js");
  assert.match(ui, /selectedPaymentMethod === "mobile-money"/);
  assert.match(ui, /create-mobile-order/);
  assert.match(read("supabase/functions/create-order/index.ts"), /body\.paymentMethod !== "usdt-trc20"/);
  const status = read("supabase/functions/payhero-status/index.ts");
  assert.match(read("supabase/functions/_shared/payhero-core.mjs"), /status\?\.success !== true/);
  assert.match(read("supabase/functions/_shared/payhero-core.mjs"), /Number\(callbackData\.Amount\) !== Number\(order\.amount_kes\)/);
  assert.match(read("supabase/functions/_shared/payhero-core.mjs"), /callbackData\.ExternalReference !== order\.id/);
});

test("callback is public and credential-like values are absent from the repository", () => {
  assert.match(read("supabase/config.toml"), /\[functions\.payhero-callback\]\s+verify_jwt = false/);
  const files = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if ([".git", "node_modules", "coverage"].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full); else files.push(full);
    }
  };
  visit(root);
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /Basic\s+[A-Za-z0-9+/]{40,}={0,2}/, `auth token-like value found in ${path.relative(root, file)}`);
    assert.doesNotMatch(source, /PAYHERO_PASSWORD\s*=\s*(?!replace-with-)[^\s#]{16,}/, `password-like value found in ${path.relative(root, file)}`);
  }
  assert.match(read("../.gitignore"), /^\.env\*$/m);
  assert.match(read("../.gitignore"), /^!\.env\.example$/m);
});

test("QR generation is local and no exchange branding is shown", () => {
  const html = read("pricing.html");
  const ui = read("js/billing.js");
  const config = read("js/billing-config.js");
  assert.match(html, /js\/vendor\/qrcode\.js/);
  assert.doesNotMatch(html, /api\.qrserver|chart\.googleapis/i);
  assert.match(read("js/vendor/qrcode.js"), /qr\.addData\(String\(text\)\)/);
  assert.match(ui, /localMockActive\(\)/);
  assert.doesNotMatch(ui, /IEABillingTestMode|test-status-scenario|test-payhero-scenario/);
  assert.doesNotMatch(html, /Binance|Bybit|assets\/binance-logo\.png/i);
  assert.doesNotMatch(config, /anon-key-value|service-role-key-value/i);
  assert.match(read(".gitignore"), /js\/billing-local-override\.js/);
  assert.match(read("js/billing-local-override.example.js"), /enabled: true/);
  assert.doesNotMatch(read("js/billing-local-override.example.js"), /address|contract|token/i);
  assert.match(html, /Payments are sent directly on the Tron network\. We never ask for your wallet's private keys or seed phrase\./);
});

test("Pricing appears in desktop and mobile navigation and is active on pricing", () => {
  const landing = read("index.html");
  const pricing = read("pricing.html");
  assert.match(landing, /How it works<\/a>[\s\S]*?<a href="\/pricing" class="nav-link">Pricing<\/a>[\s\S]*?<a href="#documentation" class="nav-link">Docs/);
  assert.match(landing, /<a href="\/pricing">Pricing<\/a>/);
  assert.match(pricing, /How it works<\/a>[\s\S]*?<a href="\/pricing" class="nav-link" aria-current="page">Pricing<\/a>[\s\S]*?<a href="\/#documentation"/);
  assert.match(pricing, /class="menu-toggle"/);
  assert.match(pricing, /<nav class="main-nav" id="main-nav"[\s\S]*?aria-label="Primary navigation"/);
  assert.match(pricing, /href="\/#platforms"/);
});

test("shipped HTML and JavaScript contain no obsolete test or demo copy", () => {
  const visit = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) return visit(relative);
    return /\.(?:html|js)$/i.test(entry.name) ? [relative] : [];
  });
  for (const file of [...visit("." )].filter((f) => !f.startsWith(`tests${path.sep}`))) {
    assert.doesNotMatch(read(file), /TEST MODE|\bdemo\b|no real payment/i, `${file} contains obsolete user-facing copy`);
  }
  assert.doesNotMatch(read("pricing.html"), /local-test-banner|test-mode/i);
});

test("local mock can activate only on exact loopback hostnames with ignored override", () => {
  const window = {};
  vm.runInNewContext(read("js/billing-mock-guard.js"), { window });
  const guard = window.IEABillingMockGuard;
  for (const host of ["localhost", "127.0.0.1"]) {
    assert.equal(guard.isAllowedHost(host), true);
    assert.equal(guard.isActive(host, { enabled: true }), true);
    assert.equal(guard.isActive(host, { enabled: false }), false);
  }
  for (const host of ["arcadefx.live", "www.arcadefx.live", "localhost.evil", "192.168.1.5", "[::1]"]) {
    assert.equal(guard.isAllowedHost(host), false, host);
    assert.equal(guard.isActive(host, { enabled: true }), false, host);
  }
  const ui = read("js/billing.js");
  assert.match(ui, /localMockActive\(\) && selectedPaymentMethod !== "mobile-money"/);
  assert.match(ui, /if \(localMockActive\(\)\) return mockRequest/);
  assert.match(ui, /create-order" \|\| name === "check-payment"\) return Promise\.resolve\(\{ code: "INVALID_PAYMENT_METHOD" \}\)/);
  assert.doesNotMatch(ui, /paymentAddress:\s*override|usdtTrc20Contract:\s*override/);
  assert.match(ui, /IEABillingLocalMockReady/);
  assert.doesNotMatch(read("pricing.html"), /URLSearchParams\(location\.search\).*testMode|testMode.*URLSearchParams/i);
  assert.match(read("pricing.html"), /Local M-Pesa payment mock is active; no payment provider is contacted/);
});

test("vendored QR renderer draws a local canvas from the raw address string", async () => {
  const source = read("js/vendor/qrcode.js");
  const window = {};
  vm.runInNewContext(source, { window, Promise });
  const rectangles = [];
  const context = { fillRect: (...args) => rectangles.push(args), fillStyle: "" };
  const canvas = { width: 0, height: 0, getContext: () => context };
  const address = "LOCAL MOCK ADDRESS";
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
  assert.match(read("supabase/.env.example"), /^PAYHERO_CHANNEL_ID=replace-with-payhero-channel-id$/m);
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
