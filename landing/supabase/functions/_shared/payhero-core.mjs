export const PAYHERO_REQUIRED_SETTINGS = Object.freeze([
  "SUPABASE_URL", "BILLING_SERVICE_ROLE_KEY", "TRONGRID_API_KEY", "RECEIPT_HASH_SECRET",
  "DEPOSIT_ADDRESS", "USDT_TRC20_CONTRACT", "PAYHERO_USERNAME", "PAYHERO_PASSWORD",
  "PAYHERO_CHANNEL_ID", "PAYHERO_BASIC_AUTH", "PAYHERO_CALLBACK_URL", "PAYHERO_API_BASE_URL",
  "PRICE_KES_MONTHLY", "PRICE_KES_ANNUAL",
]);

export function payHeroBillingReady(settings, walletValid) {
  if (!walletValid || PAYHERO_REQUIRED_SETTINGS.some((name) => !settings?.[name])) return false;
  if (!/^\d+$/.test(String(settings.PAYHERO_CHANNEL_ID)) || !String(settings.PAYHERO_BASIC_AUTH).startsWith("Basic ")) return false;
  try {
    const callback = new URL(String(settings.PAYHERO_CALLBACK_URL));
    const project = new URL(String(settings.SUPABASE_URL));
    const api = new URL(String(settings.PAYHERO_API_BASE_URL));
    if (callback.protocol !== "https:" || callback.origin !== project.origin || callback.pathname !== "/functions/v1/payhero-callback"
      || callback.search || callback.username || callback.password
      || api.protocol !== "https:" || api.hostname !== "backend.payhero.co.ke" || api.pathname !== "/") return false;
  } catch { return false; }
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
  const receipt = String(callbackData?.MpesaReceiptNumber || "");
  const referencesMatch = order.provider_reference
    ? status.reference === order.provider_reference
    : Boolean(receipt && (status.reference === receipt || status.provider_reference === receipt));
  const checkoutMatches = order.checkout_request_id
    ? callbackData?.CheckoutRequestID === order.checkout_request_id
    : typeof callbackData?.CheckoutRequestID === "string" && callbackData.CheckoutRequestID.length > 0;
  if (!callbackData || callbackData.ExternalReference !== order.id
    || Number(callbackData.Amount) !== Number(order.amount_kes)
    || !checkoutMatches
    || Number(callbackData.ResultCode) !== 0 || String(callbackData.Status || "").toUpperCase() !== "SUCCESS"
    || !referencesMatch) return { ok: false, code: "STATUS_UNVERIFIED" };
  return {
    ok: true,
    providerReference: order.provider_reference || String(status.reference || status.provider_reference || ""),
    checkoutRequestId: order.checkout_request_id || String(callbackData.CheckoutRequestID),
  };
}
