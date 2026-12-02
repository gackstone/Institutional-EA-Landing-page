import { callRpc, enabled, environment, findSubscription, jsonBody, limited, preflight, receiptCode, receiptHash, reply, safeErrorCode } from "../_shared/billing.ts";
import { kesPrice, normalizeKenyanPhone, payHeroCallbackUrl, payHeroCredentials, payHeroRequest } from "../_shared/payhero.ts";
import { isValidTronAddress, PLANS } from "../_shared/billing-core.mjs";

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!enabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    if (!await limited(request, "create-mobile-order", 4, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    const billingEnvironment = environment();
    if (!await isValidTronAddress(billingEnvironment.paymentAddress) || !await isValidTronAddress(billingEnvironment.usdtContract)) {
      return reply(request, 503, { code: "BILLING_CONFIGURATION" });
    }
    const body = await jsonBody(request);
    const plan = String(body.plan || "");
    if (!Object.hasOwn(PLANS, plan)) return reply(request, 400, { code: "INVALID_PLAN" });
    const phone = normalizeKenyanPhone(body.phoneNumber);
    if (!phone) return reply(request, 400, { code: "INVALID_PHONE" });
    const email = body.email === undefined || body.email === "" ? null : String(body.email).trim();
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return reply(request, 400, { code: "INVALID_EMAIL" });
    const name = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 120) : "";
    const current = await findSubscription(body.receiptCode);
    const subscriptionId = current?.id || crypto.randomUUID();
    const newReceipt = current ? null : receiptCode();
    const hash = current ? await receiptHash(String(body.receiptCode)) : await receiptHash(newReceipt!);
    const orderId = crypto.randomUUID();
    const amount = kesPrice(plan);
    await callRpc("create_payhero_order", {
      p_id: orderId, p_plan: plan, p_amount_kes: amount, p_email: email,
      p_subscription_id: subscriptionId, p_receipt_hash: hash, p_issue_receipt: Boolean(newReceipt),
    });
    const { channelId } = payHeroCredentials();
    let payment: Record<string, unknown>;
    try {
      payment = await payHeroRequest("https://backend.payhero.co.ke/api/v2/payments", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount, phone_number: phone, channel_id: channelId, provider: "m-pesa",
          external_reference: orderId, customer_name: name || undefined, callback_url: payHeroCallbackUrl() }),
      });
    } catch (error) {
      await callRpc("set_payhero_order_status", { p_order_id: orderId, p_status: "failed" });
      throw error;
    }
    if (payment.success !== true || typeof payment.reference !== "string" || !payment.reference
      || typeof payment.CheckoutRequestID !== "string" || !payment.CheckoutRequestID) {
      await callRpc("set_payhero_order_status", { p_order_id: orderId, p_status: "failed" });
      return reply(request, 502, { code: "PAYHERO_ERROR" });
    }
    const saved = await callRpc("set_payhero_reference", {
      p_order_id: orderId, p_provider_reference: payment.reference, p_checkout_request_id: payment.CheckoutRequestID,
    });
    if (!saved) return reply(request, 503, { code: "API_ERROR" });
    return reply(request, 201, { orderId, plan, amountKes: amount, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      receiptCode: newReceipt });
  } catch (error) {
    return reply(request, 400, { code: safeErrorCode(error) });
  }
});
