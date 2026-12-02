import { corsHeaders, paymentBackendEnabled, findSubscription, jsonBody, reply, safeErrorCode } from "../_shared/billing.ts";
import { isAllowedOrigin } from "../_shared/cors-core.mjs";

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    const origin = request.headers.get("origin");
    if (!isAllowedOrigin(origin)) return reply(request, 403, { code: "ORIGIN_NOT_ALLOWED" });
    return new Response(null, { status: 204, headers: corsHeaders(origin, "POST, OPTIONS") });
  }
  if (request.method !== "POST") return reply(request, 405, { code: "METHOD_NOT_ALLOWED" });
  const origin = request.headers.get("origin");
  if (!isAllowedOrigin(origin)) return reply(request, 403, { code: "ORIGIN_NOT_ALLOWED" });
  if (!paymentBackendEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    const { receiptCode } = await jsonBody(request);
    const subscription = await findSubscription(receiptCode);
    if (!subscription) return reply(request, 200, { status: "expired", expiresAt: null });
    return reply(request, 200, { status: Date.parse(subscription.expires_at) > Date.now() ? "active" : "expired", expiresAt: subscription.expires_at });
  } catch (error) {
    return reply(request, 503, { code: safeErrorCode(error) });
  }
});
