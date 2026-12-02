import { corsHeaders, enabled } from "../_shared/billing.ts";
import { isValidTronAddress } from "../_shared/billing-core.mjs";
import { payHeroBillingReady } from "../_shared/payhero-core.mjs";

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "GET" || origin !== "https://arcadefx.live") {
    return new Response(JSON.stringify({ code: "NOT_ALLOWED" }), { status: 403, headers: corsHeaders(origin) });
  }
  const paymentAddress = Deno.env.get("DEPOSIT_ADDRESS") || null;
  const usdtTrc20Contract = Deno.env.get("USDT_TRC20_CONTRACT") || null;
  const addressValid = Boolean(paymentAddress && usdtTrc20Contract
    && await isValidTronAddress(paymentAddress) && await isValidTronAddress(usdtTrc20Contract));
  if (!payHeroBillingReady(Deno.env.toObject(), addressValid)) {
    return new Response(JSON.stringify({ code: "BILLING_CONFIGURATION" }), { status: 503, headers: corsHeaders(origin) });
  }
  return new Response(JSON.stringify({
    enabled: enabled(),
    paymentAddress,
    usdtTrc20Contract,
    pricesKes: { monthly: Number(Deno.env.get("PRICE_KES_MONTHLY")), annual: Number(Deno.env.get("PRICE_KES_ANNUAL")) },
    cardAvailable: false,
    airtelAvailable: false,
  }), { status: 200, headers: corsHeaders(origin) });
});
