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
  assert.match(billing, /window\.location\.href = "\/pricing"/);
  assert.match(billing, /document\.addEventListener\("click", handleWindowsClick, true\)/);
  assert.match(billing, /if \(data\.paymentBackendAvailable\)/);
  assert.doesNotMatch(billing, /show\("#payments-closed"\)/);
  assert.doesNotMatch(billing, /if \(!data\.enabled\)[\s\S]{0,200}download\(/);
});

test("Binance readiness excludes PayHero settings and payment cards collapse on narrow screens", () => {
  const envExample = read("supabase/.env.example");
  const shared = read("supabase/functions/_shared/billing.ts");
  const core = read("supabase/functions/_shared/billing-core.mjs");
  assert.match(envExample, /^BINANCE_USDT_ENABLED=true$/m);
  assert.match(envExample, /^PAYHERO_ENABLED=false$/m);
  assert.match(envExample, /^PAYHERO_BASIC_AUTH=Basic replace-with-payhero-basic-auth-token$/m);
  assert.match(shared, /return binanceBillingReady\(Deno\.env\.toObject\(\)\)/);
  assert.match(shared, /Deno\.env\.get\("PAYHERO_ENABLED"\) === "true"/);
  assert.match(core, /export function binanceBillingReady/);
  assert.match(core, /BINANCE_TRC20_ADDRESS = "TPP26iUrsJmstHVGh38rHYBipo6drZvj9D"/);
  assert.match(envExample, /^DEPOSIT_ADDRESS=TPP26iUrsJmstHVGh38rHYBipo6drZvj9D$/m);
  assert.doesNotMatch(core.slice(core.indexOf("export function binanceBillingReady"), core.indexOf("export function exactAmount")), /PAYHERO/);
  assert.match(read("css/billing.css"), /@media \(max-width: 600px\)[\s\S]*?\.billing-plans \{ grid-template-columns: 1fr; \}/);
});

test("pricing renders without provider config and keeps the unavailable placeholder removed", () => {
  const html = read("pricing.html");
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.match(html, /id="pricing-view">/);
  assert.doesNotMatch(html, /Secure checkout is unavailable/);
  const retiredPlaceholder = ["Payments", " opening soon"].join("");
  assert.doesNotMatch(html, new RegExp(retiredPlaceholder, "i"));
  assert.match(html, /Monthly/);
  assert.match(html, /50 <span>USD<\/span>/);
  assert.match(html, /300 <span>USD<\/span>/);
  assert.match(html, /Save 300 USD vs paying monthly \(50%\)/);
  assert.doesNotMatch(html, /WhatsApp Support/);
  assert.match(html, /value="mobile-money" disabled/);
  assert.match(html, /Mobile Money \(M-Pesa \/ Airtel\)/);
  assert.match(html, /value="card" disabled/);
  assert.match(html, /Visa, Mastercard, Verve via 3D Secure/);
  assert.equal((html.match(/class="coming-soon-ribbon"/g) || []).length, 2);
  assert.match(html, /class="available-badge">AVAILABLE/);
  assert.doesNotMatch(html, /Phone Number \(Optional/);
  assert.doesNotMatch(html, /Email \(optional, for support only\)/);
  assert.doesNotMatch(html, /id="selected-plan"/);
  const landing = read("index.html");
  assert.equal((landing.match(/WhatsApp Support/g) || []).length, 1);
  assert.match(landing, /<footer class="site-footer" id="footer">[\s\S]*WhatsApp Support/);
  assert.doesNotMatch(landing.slice(0, landing.indexOf('<footer class="site-footer"')), /WhatsApp Support|wa\.me/);
  assert.match(html, /Only send USDT through the TRON \(TRC20\) network/);
  assert.match(html, /does not renew automatically/);
  assert.match(html, /for legal review/);
});

test("brand accents use the blue palette while functional green statuses stay green", () => {
  const styles = read("css/style.css");
  const billingStyles = read("css/billing.css");
  assert.match(styles, /--color-primary: #2563eb/);
  assert.match(styles, /--color-primary-hover: #1d4ed8/);
  assert.match(styles, /--color-primary-bright: #3b82f6/);
  assert.match(styles, /--color-primary-light: #93c5fd/);
  assert.match(styles, /--color-primary-soft: #eff6ff/);
  assert.match(styles, /\.release-status-dot[\s\S]*?background-color: #1fa35a/);
  assert.match(styles, /\.pill-green[\s\S]*?background-color: #1fa35a/);
  assert.match(billingStyles, /\.available-badge[\s\S]*?background: #e6f6ed; color: #137943/);
  assert.match(billingStyles, /\.billing-confirmed[\s\S]*?color: #146c3c/);
  assert.match(styles, /--color-bg: #ffffff/);
  assert.match(styles, /--color-surface-muted: #f7faf8/);
});

test("Binance is the only live method and defaults selected", () => {
  const html = read("pricing.html");
  assert.match(html, /value="mobile-money"/);
  assert.match(html, /value="card" disabled/);
  assert.match(html, /value="usdt-trc20" checked/);
  assert.match(html, /Proceed to Secure Payment →/);
  const ui = read("js/billing.js");
  assert.match(ui, /selectedPaymentMethod !== "usdt-trc20"/);
  assert.match(ui, /!config\?\.binanceAvailable/);
  assert.match(ui, /if \(input\.disabled\) return/);
  assert.match(ui, /if \(!localMockActive\(\) && selectedPaymentMethod !== "usdt-trc20"\)/);
  assert.match(read("supabase/functions/create-order/index.ts"), /body\.paymentMethod !== "usdt-trc20"/);
  assert.match(read("supabase/functions/billing-config/index.ts"), /diagnostics: \{ code: binanceAvailable \? "READY" : "BINANCE_CONFIGURATION", missing \}/);
  assert.match(read("supabase/functions/billing-config/index.ts"), /status: 200/);
  assert.doesNotMatch(read("supabase/functions/billing-config/index.ts"), /return new Response[\s\S]{0,160}status: 503/);
  assert.match(read("supabase/functions/create-mobile-order/index.ts"), /if \(!payHeroEnabled\(\)\)/);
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

test("checkout displays the supplied QR image without generating a replacement", () => {
  const html = read("pricing.html");
  const ui = read("js/billing.js");
  const config = read("js/billing-config.js");
  assert.match(html, /src="assets\/binance-usdt-trc20-qr\.png"/);
  assert.doesNotMatch(html, /js\/vendor\/qrcode\.js|IEAQRCode\.toCanvas/);
  assert.deepEqual(fs.readFileSync(path.join(root, "assets/binance-usdt-trc20-qr.png")).subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  assert.match(ui, /localMockActive\(\)/);
  assert.doesNotMatch(ui, /IEABillingTestMode|test-status-scenario|test-payhero-scenario/);
  assert.doesNotMatch(html, /assets\/binance-logo\.png/i);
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

test("billing points to the existing Supabase project and server validates payment address", () => {
  assert.match(read("supabase/config.toml"), /\[remotes\.production\][\s\S]*project_id = "itnxilvehaeokxvauujk"/);
  assert.match(read("js/billing-config.js"), /https:\/\/itnxilvehaeokxvauujk\.supabase\.co/);
  assert.match(read("js/billing-config.js"), /sb_publishable_/);
  assert.match(read("supabase/functions/billing-config/index.ts"), /isValidTronAddress\(paymentAddress\)/);
  assert.match(read("supabase/.env.example"), /^PAYHERO_CHANNEL_ID=replace-with-payhero-channel-id$/m);
});

test("payment screen includes exact network and amount warnings plus restore, TXID and private download routes", () => {
  const html = read("pricing.html");
  assert.match(html, /Tron \(TRC20\)/i);
  assert.match(html, /Only send USDT through the TRON \(TRC20\) network/);
  assert.match(html, /Send the exact amount shown/);
  assert.match(html, /Do not send other tokens or NFTs/);
  assert.match(html, /Already subscribed\? Restore access/);
  assert.match(html, /Transaction ID \(TXID\)/);
  assert.match(html, /Verify payment/);
  assert.match(html, /Check the first and last 6 characters match your wallet/);
  const downloader = read("supabase/functions/get-download/index.ts");
  assert.match(downloader, /findSubscription/);
  assert.match(downloader, /record_download/);
  assert.match(downloader, /expiresIn: 300/);
});
