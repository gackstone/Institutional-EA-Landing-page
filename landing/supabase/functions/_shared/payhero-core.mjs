export const PAYHERO_REQUIRED_SETTINGS = Object.freeze([
  "SUPABASE_URL", "BILLING_SERVICE_ROLE_KEY", "TRONGRID_API_KEY", "RECEIPT_HASH_SECRET",
  "DEPOSIT_ADDRESS", "USDT_TRC20_CONTRACT", "PAYHERO_USERNAME", "PAYHERO_PASSWORD",
  "PAYHERO_CHANNEL_ID", "PAYHERO_BASIC_AUTH", "PRICE_KES_MONTHLY", "PRICE_KES_ANNUAL",
]);

export function payHeroBillingReady(settings, walletValid) {
  if (!walletValid || PAYHERO_REQUIRED_SETTINGS.some((name) => !settings?.[name])) return false;
  if (!/^\d+$/.test(String(settings.PAYHERO_CHANNEL_ID)) || !String(settings.PAYHERO_BASIC_AUTH).startsWith("Basic ")) return false;
  return ["PRICE_KES_MONTHLY", "PRICE_KES_ANNUAL"].every((name) => /^\d+$/.test(String(settings[name])) && Number(settings[name]) > 0);
}

export function normalizeKenyanPhone(value) {
  const raw = String(value || "").replace(/[\s()-]/g, "");
  const digits = raw.startsWith("+") ? raw.slice(1) : raw;
  const normalized = digits.startsWith("0") ? `254${digits.slice(1)}` : digits.startsWith("7") || digits.startsWith("1") ? `254${digits}` : digits;
  return /^254(?:7|1)\d{8}$/.test(normalized) ? normalized : null;
}

export function verifyPayHeroSuccess({ status, callback, order }) {
  const callbackData = callback?.response && typeof callback.response === "object" ? callback.response : callback;
  const state = String(status?.status || "").toUpperCase();
  if (status?.success !== true && ["FAILED", "CANCELLED", "CANCELED"].includes(state)) {
    return { ok: false, code: state === "FAILED" ? "PAYMENT_FAILED" : "PAYMENT_CANCELLED" };
  }
  if (status?.success !== true || state !== "SUCCESS") return { ok: false, code: "PENDING" };
  if (!callbackData || callbackData.ExternalReference !== order.id
    || Number(callbackData.Amount) !== Number(order.amount_kes)
    || callbackData.CheckoutRequestID !== order.checkout_request_id
    || Number(callbackData.ResultCode) !== 0 || String(callbackData.Status || "").toUpperCase() !== "SUCCESS"
    || status.reference !== order.provider_reference) return { ok: false, code: "STATUS_UNVERIFIED" };
  return { ok: true };
}
