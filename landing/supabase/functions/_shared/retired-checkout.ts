const headers = {
  "Access-Control-Allow-Origin": "https://arcadefx.live",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

export function retiredCheckout(request: Request): Response {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  return new Response(JSON.stringify({
    code: "CHECKOUT_MOVED",
    message: "Checkout has moved to the authenticated Institutional EA account portal.",
    url: "https://portal.arcadefx.live/account/subscription",
  }), { status: 410, headers });
}
