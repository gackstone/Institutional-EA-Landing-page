import { callRpc, clientHash, paymentBackendEnabled, environment, findSubscription, jsonBody, limited, preflight, reply, safeErrorCode } from "../_shared/billing.ts";
import { supabaseApiKeyHeaders } from "../_shared/billing-core.mjs";

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;
  if (!paymentBackendEnabled()) return reply(request, 503, { code: "PAYMENTS_CLOSED" });
  try {
    const { receiptCode } = await jsonBody(request);
    const subscription = await findSubscription(receiptCode);
    if (!subscription || Date.parse(subscription.expires_at) <= Date.now()) return reply(request, 403, { code: "SUBSCRIPTION_EXPIRED" });
    const ipHash = await clientHash(request);
    if (!await limited(request, `download-sub:${subscription.id}`, 12, 3600)) return reply(request, 429, { code: "RATE_LIMITED" });
    const allowed = await callRpc("record_download", { p_subscription_id: subscription.id, p_ip_hash: ipHash });
    if (!allowed) return reply(request, 429, { code: "RATE_LIMITED" });

    const base = environment().url;
    const key = environment().key;
    const bucket = Deno.env.get("INSTALLER_BUCKET") || "installers";
    const path = `${base}/storage/v1/object/sign/${encodeURIComponent(bucket)}/InstitutionalEA-Setup.exe`;
    const signed = await fetch(path, {
      method: "POST", headers: { ...supabaseApiKeyHeaders(key), "content-type": "application/json" },
      body: JSON.stringify({ expiresIn: 300, download: "InstitutionalEA-Setup.exe" }),
    });
    if (!signed.ok) return reply(request, 503, { code: "DOWNLOAD_UNAVAILABLE" });
    const data = await signed.json();
    const signedUrl = data.signedURL || data.signedUrl;
    if (typeof signedUrl !== "string") return reply(request, 503, { code: "DOWNLOAD_UNAVAILABLE" });
    const fullUrl = signedUrl.startsWith("http") ? signedUrl : `${base}/storage/v1${signedUrl.startsWith("/") ? "" : "/"}${signedUrl}`;
    return reply(request, 200, { url: fullUrl, expiresIn: 300, fileName: "InstitutionalEA-Setup.exe", expiresAt: subscription.expires_at });
  } catch (error) {
    return reply(request, 503, { code: safeErrorCode(error) });
  }
});
