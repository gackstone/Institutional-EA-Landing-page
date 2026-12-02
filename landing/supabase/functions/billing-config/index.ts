import { corsHeaders, enabled } from "../_shared/billing.ts";
import { isValidTronAddress } from "../_shared/billing-core.mjs";

Deno.serve((request: Request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "GET" || origin !== "https://arcadefx.live") {
    return new Response(JSON.stringify({ code: "NOT_ALLOWED" }), { status: 403, headers: corsHeaders(origin) });
  }
  const paymentAddress = Deno.env.get("DEPOSIT_ADDRESS") || null;
  const usdtTrc20Contract = Deno.env.get("USDT_TRC20_CONTRACT") || null;
  if (!paymentAddress || !usdtTrc20Contract || !await isValidTronAddress(paymentAddress) || !await isValidTronAddress(usdtTrc20Contract)) {
    return new Response(JSON.stringify({ code: "BILLING_CONFIGURATION" }), { status: 503, headers: corsHeaders(origin) });
  }
  return new Response(JSON.stringify({
    enabled: enabled(),
    paymentAddress,
    usdtTrc20Contract,
  }), { status: 200, headers: corsHeaders(origin) });
});
