export const PRODUCTION_ORIGINS = Object.freeze([
  "https://arcadefx.live",
  "https://www.arcadefx.live",
]);

export function isAllowedOrigin(origin) {
  return typeof origin === "string" && PRODUCTION_ORIGINS.includes(origin);
}

export function buildCorsHeaders(origin, methods = "GET, POST, OPTIONS") {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, x-retry-count, traceparent, tracestate, baggage",
    "access-control-allow-methods": methods,
    "access-control-max-age": "86400",
    vary: "Origin",
  };
  if (isAllowedOrigin(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}
