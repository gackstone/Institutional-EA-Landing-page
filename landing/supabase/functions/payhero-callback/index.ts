import { callRpc, environment, reply, validOrderId } from "../_shared/billing.ts";

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return reply(request, 405, { code: "METHOD_NOT_ALLOWED" });
  let body: unknown;
  try { body = await request.json(); } catch { return reply(request, 400, { code: "INVALID_REQUEST" }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return reply(request, 400, { code: "INVALID_REQUEST" });
  const callback = body as Record<string, unknown>;
  const nested = callback.response && typeof callback.response === "object" ? callback.response as Record<string, unknown> : callback;
  const external = nested.ExternalReference ?? callback.ExternalReference;
  if (!validOrderId(external)) return reply(request, 200, { received: true });
  try {
    await callRpc("save_payhero_callback", { p_order_id: external, p_raw_callback: body });
    const { url, key } = environment();
    const result = await fetch(`${url}/functions/v1/payhero-status`, {
      method: "POST", headers: { apikey: key, authorization: `Bearer ${key}`, origin: "https://arcadefx.live", "content-type": "application/json" },
      body: JSON.stringify({ orderId: external }),
    });
    if (!result.ok) return reply(request, 202, { received: true });
    return reply(request, 200, { received: true });
  } catch {
    // Return success so PayHero does not retry endlessly; the customer can poll status.
    return reply(request, 202, { received: true });
  }
});
