import { isValidTronAddress, verifySolidifiedTransfer } from "../_shared/billing-core.mjs";
import { binanceEnabled, callRpc, db, environment, findOrder, jsonBody, limited, preflight, receiptHash, reply, safeErrorCode, tronTransfer, validOrderId } from "../_shared/billing.ts";

async function confirmSolidified(txid: string): Promise<boolean | null> {
  const key = Deno.env.get("TRONGRID_API_KEY");
  if (!key) throw new Error("TRONGRID_CONFIGURATION");
  const response = await fetch("https://api.trongrid.io/walletsolidity/gettransactioninfobyid", {
    method: "POST", headers: { "TRON-PRO-API-KEY": key, "content-type": "application/json" }, body: JSON.stringify({ value: txid }),
  });
  if (!response.ok) throw new Error("TRONGRID_ERROR");
  const result = await response.json();
  if (!result.id) return null;
  return result.receipt?.result === "SUCCESS";
}

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!binanceEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    if (!await limited(request, "check-payment", 12, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    const body = await jsonBody(request);
    if (!validOrderId(body.orderId)) return reply(request, 400, { code: "INVALID_ORDER" });
    const requestedTxid = body.txid === undefined || body.txid === "" ? "" : String(body.txid).trim().toLowerCase();
    if (requestedTxid && !/^[a-f0-9]{64}$/.test(requestedTxid)) return reply(request, 400, { code: "INVALID_TXID" });
    const order = await findOrder(body.orderId);
    if (!order) return reply(request, 404, { code: "ORDER_NOT_FOUND" });
    if (!await limited(request, `check-payment-order:${order.id}`, 8, 900)) return reply(request, 429, { code: "RATE_LIMITED" });
    if (order.status === "paid") return reply(request, 200, { code: "ALREADY_PAID" });
    if (order.status !== "pending" || Date.now() >= Date.parse(order.expires_at)) {
      await db(`orders?id=eq.${encodeURIComponent(order.id)}&status=eq.pending`, { method: "PATCH", body: JSON.stringify({ status: "expired" }) });
      return reply(request, 410, { code: "ORDER_EXPIRED" });
    }

    const result = await tronTransfer(requestedTxid || undefined, order);
    if (result.code) {
      if (Date.now() >= Date.parse(order.expires_at) && result.code === "PENDING") {
        await db(`orders?id=eq.${encodeURIComponent(order.id)}&status=eq.pending`, { method: "PATCH", body: JSON.stringify({ status: "expired" }) });
        return reply(request, 410, { code: "ORDER_EXPIRED" });
      }
      return reply(request, 200, { code: result.code });
    }
    const transfer = result.transfer;
    const config = environment();
    if (!await isValidTronAddress(config.paymentAddress) || !await isValidTronAddress(config.usdtContract)) {
      return reply(request, 503, { code: "BILLING_CONFIGURATION" });
    }
    const evaluated = await verifySolidifiedTransfer({
      transfer, order, paymentAddress: config.paymentAddress, usdtContract: config.usdtContract,
      getReceipt: confirmSolidified,
    });
    if (!evaluated.ok) return reply(request, 200, { code: evaluated.code });

    const receiptCode = typeof body.receiptCode === "string" ? body.receiptCode : "";
    if (order.issue_receipt && (!receiptCode || await receiptHash(receiptCode) !== order.receipt_hash)) {
      return reply(request, 400, { code: "RECEIPT_CODE_MISMATCH" });
    }

    try {
      const payment = await callRpc("complete_order", {
        p_order_id: order.id, p_txid: evaluated.txid, p_token_contract: config.usdtContract,
        p_recipient: config.paymentAddress, p_amount: Number(order.exact_amount),
        p_block_timestamp: new Date(evaluated.timestamp).toISOString(),
      });
      const subscription = payment?.[0] || payment;
      return reply(request, 200, {
        code: "PAYMENT_CONFIRMED", expiresAt: subscription.expires_at,
        receiptCode: subscription.issue_receipt ? receiptCode : null,
      });
    } catch (error) {
      const detail = String((error as any)?.detail || "");
      if (detail.includes("TXID_USED")) return reply(request, 409, { code: "TXID_USED" });
      if (detail.includes("ORDER_EXPIRED")) return reply(request, 410, { code: "ORDER_EXPIRED" });
      return reply(request, 503, { code: safeErrorCode(error) });
    }
  } catch (error) {
    return reply(request, 503, { code: safeErrorCode(error) });
  }
});
