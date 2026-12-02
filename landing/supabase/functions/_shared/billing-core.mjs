// Server-side Supabase credential helpers for legacy receipt downloads only.
export function supabaseSecretKey(settings) {
  const explicit = settings?.BILLING_SERVICE_ROLE_KEY || settings?.SUPABASE_SECRET_KEY || settings?.SUPABASE_SERVICE_ROLE_KEY;
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
  try {
    const secretKeys = JSON.parse(settings?.SUPABASE_SECRET_KEYS || "{}");
    return typeof secretKeys.default === "string" && secretKeys.default.trim() ? secretKeys.default.trim() : "";
  } catch { return ""; }
}

export function supabaseApiKeyHeaders(key) {
  const headers = { apikey: key };
  if (!key.startsWith("sb_")) headers.authorization = `Bearer ${key}`;
  return headers;
}

export function paymentBackendReady(settings) {
  return Boolean(settings?.SUPABASE_URL && supabaseSecretKey(settings) && settings?.RECEIPT_HASH_SECRET);
}
