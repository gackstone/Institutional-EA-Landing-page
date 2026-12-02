import { callRpc, payHeroEnabled, findPayheroOrder, jsonBody, limited, preflight, receiptHash, reply, safeErrorCode, validOrderId } from "../_shared/billing.ts";
import { payHeroApiUrl, payHeroRequest } from "../_shared/payhero.ts";
import { verifyPayHeroSuccess } from "../_shared/payhero-core.mjs";

async function verifyOrder(request: Request, orderId: string, code?: string, rawCallback?: unknown) {
  const order = await findPayheroOrder(orderId);
  if (!order) return reply(request, 404, { code: "ORDER_NOT_FOUND" });
  if (rawCallback !== undefined) await callRpc("save_payhero_callback", { p_order_id: orderId, p_raw_callback: rawCallback });
  if (order.status === "paid") {
    const settled = await callRpc("complete_payhero_order", {
      p_order_id: orderId, p_provider_reference: order.provider_reference,
      p_checkout_request_id: order.checkout_request_id, p_expiry: new Date().toISOString(),
    });
    const payment = settled?.[0] || settled;
    return reply(request, 200, { code: "PAYMENT_CONFIRMED", expiresAt: payment?.expires_at || null, alreadyPaid: true });
  }
  if (order.status !== "paid" && Date.parse(order.expires_at) <= Date.now()) {
    await callRpc("set_payhero_order_status", { p_order_id: orderId, p_status: "expired" });
    return reply(request, 200, { code: "ORDER_EXPIRED" });
  }
  const callback = order.raw_callback && typeof order.raw_callback === "object" ? order.raw_callback as Record<string, unknown> : null;
  const callbackData = callback?.response && typeof callback.response === "object"
    ? callback.response as Record<string, unknown> : callback;
  const receiptCode = String(callbackData?.MpesaReceiptNumber || "");
  const lookupReference = order.provider_reference || receiptCode;
  if (!lookupReference) return reply(request, 200, { code: "PENDING" });
  const status = await payHeroRequest(`${payHeroApiUrl("/api/v2/transaction-status")}?reference=${encodeURIComponent(lookupReference)}`, { method: "GET" });
  const verified = verifyPayHeroSuccess({ status, callback, order });
  if (verified.code === "PAYMENT_FAILED" || verified.code === "PAYMENT_CANCELLED") {
    await callRpc("set_payhero_order_status", { p_order_id: orderId, p_status: verified.code === "PAYMENT_FAILED" ? "failed" : "cancelled" });
    return reply(request, 200, { code: verified.code });
  }
  if (verified.code === "STATUS_UNVERIFIED") {
    await callRpc("set_payhero_order_status", { p_order_id: orderId, p_status: "pending" });
    return reply(request, 200, { code: "STATUS_UNVERIFIED" });
  }
  if (!verified.ok) return reply(request, 200, { code: verified.code });
  const result = await callRpc("complete_payhero_order", {
    p_order_id: orderId, p_provider_reference: verified.providerReference,
    p_checkout_request_id: verified.checkoutRequestId, p_expiry: status.transaction_date || new Date().toISOString(),
  });
  const payment = result?.[0] || result;
  if (!payment?.expires_at) return reply(request, 503, { code: "API_ERROR" });
  const validReceipt = typeof code === "string" && code.length <= 100 && await receiptHash(code) === order.receipt_hash;
  return reply(request, 200, { code: "PAYMENT_CONFIRMED", expiresAt: payment.expires_at, receiptCode: validReceipt ? code : null,
    alreadyPaid: Boolean(payment.already_paid) });
}

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!payHeroEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    if (!await limited(request, "payhero-status", 24, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    const body = await jsonBody(request);
    if (!validOrderId(body.orderId)) return reply(request, 400, { code: "ORDER_NOT_FOUND" });
    return await verifyOrder(request, body.orderId, typeof body.receiptCode === "string" ? body.receiptCode : undefined);
  } catch (error) {
    return reply(request, 503, { code: safeErrorCode(error) });
  }
});

export { verifyOrder };
