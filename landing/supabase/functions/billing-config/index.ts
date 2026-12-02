import { binanceEnabled, corsHeaders, paymentBackendEnabled, payHeroEnabled } from "../_shared/billing.ts";
import { BINANCE_TRC20_ADDRESS, isValidTronAddress, TRON_USDT_CONTRACT } from "../_shared/billing-core.mjs";

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "GET" || origin !== "https://arcadefx.live") {
    return new Response(JSON.stringify({ code: "NOT_ALLOWED" }), { status: 403, headers: corsHeaders(origin) });
  }
  const paymentAddress = Deno.env.get("DEPOSIT_ADDRESS") || null;
  const usdtTrc20Contract = Deno.env.get("USDT_TRC20_CONTRACT") || null;
  const addressValid = Boolean(paymentAddress === BINANCE_TRC20_ADDRESS && usdtTrc20Contract === TRON_USDT_CONTRACT
    && await isValidTronAddress(paymentAddress) && await isValidTronAddress(usdtTrc20Contract));
  return new Response(JSON.stringify({
    enabled: binanceEnabled() && addressValid,
    binanceAvailable: binanceEnabled() && addressValid,
    paymentBackendAvailable: paymentBackendEnabled(),
    paymentAddress: addressValid ? paymentAddress : null,
    usdtTrc20Contract: addressValid ? usdtTrc20Contract : null,
    pricesUsdt: { monthly: 50, annual: 300 },
    mobileMoneyAvailable: false,
    payHeroConfigured: payHeroEnabled(),
    cardAvailable: false,
  }), { status: 200, headers: corsHeaders(origin) });
});
