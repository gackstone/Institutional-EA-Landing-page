export { normalizeKenyanPhone } from "./payhero-core.mjs";

export function payHeroCredentials() {
  const username = Deno.env.get("PAYHERO_USERNAME");
  const password = Deno.env.get("PAYHERO_PASSWORD");
  const channelId = Deno.env.get("PAYHERO_CHANNEL_ID");
  const authorization = Deno.env.get("PAYHERO_BASIC_AUTH");
  if (!username || !password || !/^\d+$/.test(channelId || "") || !authorization?.startsWith("Basic ")) {
    throw new Error("PAYHERO_CONFIGURATION");
  }
  return { channelId: Number(channelId), authorization };
}

export async function payHeroRequest(url: string, init: RequestInit = {}) {
  const { authorization } = payHeroCredentials();
  const response = await fetch(url, {
    ...init,
    headers: { authorization, ...(init.headers || {}) },
    signal: init.signal || AbortSignal.timeout(12_000),
  });
  let body: Record<string, unknown>;
  try { body = await response.json(); } catch { throw new Error("PAYHERO_ERROR"); }
  if (!response.ok || !body || typeof body !== "object") throw new Error("PAYHERO_ERROR");
  return body;
}

export function kesPrice(plan: string): number {
  if (plan !== "monthly" && plan !== "annual") throw new Error("INVALID_PLAN");
  const name = plan === "monthly" ? "PRICE_KES_MONTHLY" : "PRICE_KES_ANNUAL";
  const value = Deno.env.get(name) || "";
  if (!/^\d+$/.test(value) || Number(value) < 1) throw new Error("BILLING_CONFIGURATION");
  return Number(value);
}

export function payHeroCallbackUrl() {
  const callback = Deno.env.get("PAYHERO_CALLBACK_URL") || "";
  if (!callback) throw new Error("PAYHERO_CONFIGURATION");
  return callback;
}

export function payHeroApiUrl(path: string) {
  const base = Deno.env.get("PAYHERO_API_BASE_URL") || "";
  if (!base || !/^https:\/\/backend\.payhero\.co\.ke\/?$/.test(base)) throw new Error("PAYHERO_CONFIGURATION");
  return `${base.replace(/\/+$/, "")}${path}`;
}
