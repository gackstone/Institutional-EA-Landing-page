import { paymentBackendEnabled, findSubscription, jsonBody, limited, preflight, reply, safeErrorCode } from "../_shared/billing.ts";

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!paymentBackendEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    if (!await limited(request, "restore", 8, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    const { receiptCode } = await jsonBody(request);
    const subscription = await findSubscription(receiptCode);
    if (!subscription) return reply(request, 404, { code: "RECEIPT_NOT_FOUND" });
    const active = Date.parse(subscription.expires_at) > Date.now();
    return reply(request, 200, { status: active ? "active" : "expired", expiresAt: subscription.expires_at });
  } catch (error) {
    return reply(request, 503, { code: safeErrorCode(error) });
  }
});
