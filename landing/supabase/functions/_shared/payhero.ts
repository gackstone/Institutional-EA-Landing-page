import { environment } from "./billing.ts";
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
  const response = await fetch(url, { ...init, headers: { authorization, ...(init.headers || {}) } });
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
  const { url } = environment();
  return `${url}/functions/v1/payhero-callback`;
}
