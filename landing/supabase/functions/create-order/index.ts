import { insertWithUniqueAmount, PLANS } from "../_shared/billing-core.mjs";
import { binanceEnabled, callRpc, findSubscription, jsonBody, limited, preflight, receiptCode, receiptHash, reply, safeErrorCode } from "../_shared/billing.ts";

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!binanceEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    if (!await limited(request, "create-order", 5, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    const body = await jsonBody(request);
    if (body.paymentMethod !== "usdt-trc20") return reply(request, 400, { code: "INVALID_PAYMENT_METHOD" });
    const plan = String(body.plan || "");
    if (!Object.hasOwn(PLANS, plan)) return reply(request, 400, { code: "INVALID_PLAN" });
    const email = body.email === undefined || body.email === "" ? null : String(body.email).trim();
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return reply(request, 400, { code: "INVALID_EMAIL" });

    const current = await findSubscription(body.receiptCode);
    const subscriptionId = current?.id || crypto.randomUUID();
    const newReceipt = current ? null : receiptCode();
    const hash = current ? await receiptHash(String(body.receiptCode)) : await receiptHash(newReceipt!);
    const planInfo = PLANS[plan as keyof typeof PLANS];
    const order = await insertWithUniqueAmount({
      price: planInfo.price,
      pickSuffix: () => crypto.getRandomValues(new Uint16Array(1))[0] % 999 + 1,
      create: async (amount: string) => {
        const created = await callRpc("create_order", {
          p_id: crypto.randomUUID(), p_plan: plan, p_exact_amount: amount, p_email: email,
          p_subscription_id: subscriptionId, p_receipt_hash: hash, p_issue_receipt: Boolean(newReceipt),
        });
        if (!created) throw Object.assign(new Error("AMOUNT_COLLISION"), { detail: "billing_open_amount_unique" });
        return created;
      },
      isCollision: (error: unknown) => String((error as any)?.detail || "").includes("billing_open_amount_unique"),
      attempts: 16,
    });
    if (!order) return reply(request, 503, { code: "AMOUNT_UNAVAILABLE" });
    return reply(request, 201, {
      orderId: order.id, plan, priceUsdt: Number(order.price_usdt), exactAmount: Number(order.exact_amount).toFixed(3),
      createdAt: order.created_at, expiresAt: order.expires_at, receiptCode: newReceipt,
    });
  } catch (error) {
    return reply(request, 400, { code: safeErrorCode(error) });
  }
});
