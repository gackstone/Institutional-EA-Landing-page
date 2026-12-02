import { corsHeaders, paymentBackendEnabled, payHeroEnabled } from "../_shared/billing.ts";
import { BINANCE_TRC20_ADDRESS, binanceBillingMissingSettings, isValidTronAddress, TRON_USDT_CONTRACT } from "../_shared/billing-core.mjs";
import { isAllowedOrigin } from "../_shared/cors-core.mjs";

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    const status = isAllowedOrigin(origin) ? 204 : 403;
    return new Response(null, { status, headers: corsHeaders(origin, "GET, OPTIONS") });
  }
  if (!isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({ code: "ORIGIN_NOT_ALLOWED" }), { status: 403, headers: corsHeaders(origin, "GET, OPTIONS") });
  }
  if (request.method !== "GET") return new Response(JSON.stringify({ code: "METHOD_NOT_ALLOWED" }), { status: 405, headers: corsHeaders(origin, "GET, OPTIONS") });
  const settings = Deno.env.toObject();
  const paymentAddress = Deno.env.get("DEPOSIT_ADDRESS") || null;
  const usdtTrc20Contract = Deno.env.get("USDT_TRC20_CONTRACT") || null;
  const addressChecksumValid = Boolean(paymentAddress && usdtTrc20Contract
    && await isValidTronAddress(paymentAddress) && await isValidTronAddress(usdtTrc20Contract));
  const missing = binanceBillingMissingSettings(settings);
  if (!addressChecksumValid) missing.push("TRON_ADDRESS_INVALID");
  const binanceAvailable = missing.length === 0 && addressChecksumValid
    && paymentAddress === BINANCE_TRC20_ADDRESS && usdtTrc20Contract === TRON_USDT_CONTRACT;
  return new Response(JSON.stringify({
    enabled: binanceAvailable,
    binanceAvailable,
    paymentBackendAvailable: paymentBackendEnabled(),
    paymentAddress: binanceAvailable ? paymentAddress : null,
    usdtTrc20Contract: binanceAvailable ? usdtTrc20Contract : null,
    pricesUsdt: { monthly: 50, annual: 300 },
    mobileMoneyAvailable: false,
    payHeroConfigured: payHeroEnabled(),
    cardAvailable: false,
    diagnostics: { code: binanceAvailable ? "READY" : "BINANCE_CONFIGURATION", missing },
  }), { status: 200, headers: corsHeaders(origin, "GET, OPTIONS") });
});
