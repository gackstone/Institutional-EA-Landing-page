import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeKenyanPhone, payHeroBillingReady, verifyPayHeroSuccess } from "../supabase/functions/_shared/payhero-core.mjs";
import { BINANCE_TRC20_ADDRESS, TRON_USDT_CONTRACT, binanceBillingReady, paymentBackendReady, supabaseApiKeyHeaders, supabaseSecretKey } from "../supabase/functions/_shared/billing-core.mjs";
import { buildCorsHeaders, isAllowedOrigin } from "../supabase/functions/_shared/cors-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const settings = {
  SUPABASE_URL: "https://mock.supabase.co", BILLING_SERVICE_ROLE_KEY: "mock", TRONGRID_API_KEY: "mock",
  RECEIPT_HASH_SECRET: "mock", DEPOSIT_ADDRESS: "mock", USDT_TRC20_CONTRACT: "mock",
  PAYHERO_USERNAME: "mock", PAYHERO_PASSWORD: "mock", PAYHERO_CHANNEL_ID: "123",
  PAYHERO_BASIC_AUTH: "Basic mock", PRICE_KES_MONTHLY: "1200", PRICE_KES_ANNUAL: "7200",
  PAYHERO_CALLBACK_URL: "https://mock.supabase.co/functions/v1/payhero-callback",
  PAYHERO_API_BASE_URL: "https://backend.payhero.co.ke",
};
const order = { id: "f2bd2709-8b1d-4e56-9000-e5be4e195e90", amount_kes: 1200,
  provider_reference: "MOCK-REF", checkout_request_id: "MOCK-CHECKOUT" };
const success = (overrides = {}) => ({ success: true, status: "SUCCESS", reference: "MOCK-REF", ...overrides });
const callback = (overrides = {}) => ({ response: { ExternalReference: order.id, Amount: 1200,
  CheckoutRequestID: "MOCK-CHECKOUT", ResultCode: 0, Status: "Success", ...overrides } });

test("mocked successful STK result requires the matching PayHero status and callback", () => {
  assert.deepEqual(verifyPayHeroSuccess({ status: success(), callback: callback(), order }), {
    ok: true, providerReference: "MOCK-REF", checkoutRequestId: "MOCK-CHECKOUT",
  });
  assert.equal(normalizeKenyanPhone("0712 345 678"), "254712345678");
  assert.equal(normalizeKenyanPhone("+254112345678"), "254112345678");
  assert.equal(normalizeKenyanPhone("123"), null);
});

test("mocked failed, cancelled, timeout and status-service errors do not activate", () => {
  for (const [status, code] of [
    [{ success: false, status: "FAILED" }, "PAYMENT_FAILED"],
    [{ success: false, status: "CANCELLED" }, "PAYMENT_CANCELLED"],
    [{ success: false, status: "QUEUED" }, "PENDING"],
    [null, "PENDING"],
  ]) assert.deepEqual(verifyPayHeroSuccess({ status, callback: callback(), order }), { ok: false, code });
});

test("mismatched callback order, amount, CheckoutRequestID or provider reference are rejected", () => {
  for (const payload of [
    { callback: callback({ ExternalReference: "wrong-order" }) },
    { callback: callback({ Amount: 1199 }) },
    { callback: callback({ CheckoutRequestID: "wrong-checkout" }) },
    { status: success({ reference: "wrong-provider-reference" }) },
  ]) assert.deepEqual(verifyPayHeroSuccess({ status: payload.status || success(), callback: payload.callback || callback(), order }),
    { ok: false, code: "STATUS_UNVERIFIED" });
});

test("an initiation timeout can be reconciled by receipt code without trusting the browser", () => {
  const pendingOrder = { ...order, provider_reference: null, checkout_request_id: null };
  const timeoutCallback = callback({ MpesaReceiptNumber: "QWE123ABC", CheckoutRequestID: "LATE-CHECKOUT" });
  const result = verifyPayHeroSuccess({
    status: success({ reference: "PAYHERO-REF", provider_reference: "QWE123ABC" }),
    callback: timeoutCallback,
    order: pendingOrder,
  });
  assert.deepEqual(result, { ok: true, providerReference: "PAYHERO-REF", checkoutRequestId: "LATE-CHECKOUT" });
  assert.equal(verifyPayHeroSuccess({
    status: success({ reference: "PAYHERO-REF", provider_reference: "OTHER-RECEIPT" }),
    callback: timeoutCallback,
    order: pendingOrder,
  }).code, "STATUS_UNVERIFIED");
  const createOrder = read("supabase/functions/create-mobile-order/index.ts");
  assert.match(createOrder, /request may have reached PayHero[\s\S]*?PAYMENT_STATUS_UNVERIFIED/);
});

test("provider readiness is independent: Binance does not require PayHero and PayHero is opt-in", () => {
  assert.equal(payHeroBillingReady(settings), true);
  const missing = { ...settings }; delete missing.PAYHERO_BASIC_AUTH;
  assert.equal(payHeroBillingReady(missing), false);
  assert.equal(payHeroBillingReady({ ...settings, PRICE_KES_MONTHLY: "0" }), false);
  assert.equal(payHeroBillingReady({ ...settings, PAYHERO_CHANNEL_ID: "invalid" }), false);
  assert.equal(payHeroBillingReady({ ...settings, PAYHERO_BASIC_AUTH: "missing-prefix" }), false);
  assert.equal(payHeroBillingReady({ ...settings, PAYHERO_CALLBACK_URL: "https://evil.example/callback" }), false);
  assert.equal(payHeroBillingReady({ ...settings, PAYHERO_API_BASE_URL: "https://evil.example" }), false);
  const cryptoSettings = { SUPABASE_URL: "https://supabase.test", SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_test" }), RECEIPT_HASH_SECRET: "pepper", TRONGRID_API_KEY: "tron", DEPOSIT_ADDRESS: BINANCE_TRC20_ADDRESS, USDT_TRC20_CONTRACT: TRON_USDT_CONTRACT };
  assert.equal(paymentBackendReady(cryptoSettings), true);
  assert.equal(supabaseSecretKey(cryptoSettings), "sb_secret_test");
  assert.deepEqual(supabaseApiKeyHeaders("sb_secret_test"), { apikey: "sb_secret_test" });
  assert.deepEqual(supabaseApiKeyHeaders("eyJlegacy.jwt"), { apikey: "eyJlegacy.jwt", authorization: "Bearer eyJlegacy.jwt" });
  assert.equal(binanceBillingReady(cryptoSettings), true, "PayHero values must not be required to enable Binance USDT");
  assert.equal(binanceBillingReady({ ...cryptoSettings, BINANCE_USDT_ENABLED: "false" }), false);
  assert.equal(binanceBillingReady({ ...cryptoSettings, TRONGRID_API_KEY: "" }), false);
  assert.equal(binanceBillingReady({ ...cryptoSettings, DEPOSIT_ADDRESS: "TWrongDestination" }), false);
});

test("production CORS is allow-listed for apex and www origins with explicit preflight headers", () => {
  for (const origin of ["https://arcadefx.live", "https://www.arcadefx.live"]) {
    assert.equal(isAllowedOrigin(origin), true);
    const headers = buildCorsHeaders(origin, "GET, OPTIONS");
    assert.equal(headers["access-control-allow-origin"], origin);
    assert.equal(headers["access-control-allow-methods"], "GET, OPTIONS");
    assert.match(headers["access-control-allow-headers"], /apikey/);
    assert.match(headers["access-control-allow-headers"], /x-retry-count/);
    assert.equal(headers.vary, "Origin");
  }
  assert.equal(isAllowedOrigin("https://evil.example"), false);
  assert.equal("access-control-allow-origin" in buildCorsHeaders("https://evil.example"), false);
  const shared = read("supabase/functions/_shared/billing.ts");
  assert.match(shared, /request\.method === "OPTIONS"[\s\S]*?isAllowedOrigin\(origin\)/);
  assert.match(read("supabase/functions/subscription-status/index.ts"), /isAllowedOrigin\(origin\)/);
});

test("the paid-order database lock makes repeated callbacks idempotent", () => {
  const migration = read("supabase/migrations/20261202000003_payhero_checkout.sql");
  assert.match(migration, /select \* into v_order from billing\.payhero_orders where id = p_order_id for update/);
  assert.match(migration, /if v_order\.status = 'paid' then[\s\S]*?return jsonb_build_object\('already_paid', true/);
  assert.match(migration, /if v_order\.status <> 'pending'/);
});
