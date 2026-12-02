import { binanceBillingReady, paymentBackendReady as sharedPaymentBackendReady, selectTronGridTransfer } from "./billing-core.mjs";
import { payHeroBillingReady } from "./payhero-core.mjs";

const ORIGIN = "https://arcadefx.live";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export function corsHeaders(origin: string | null): HeadersInit {
  return {
    ...JSON_HEADERS,
    "access-control-allow-origin": origin === ORIGIN ? ORIGIN : "null",
    "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    vary: "Origin",
  };
}

export function reply(request: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request.headers.get("origin")) });
}

export function preflight(request: Request): Response | null {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
  if (request.method !== "POST") return reply(request, 405, { code: "METHOD_NOT_ALLOWED" });
  if (request.headers.get("origin") !== ORIGIN) return reply(request, 403, { code: "ORIGIN_NOT_ALLOWED" });
  return null;
}

export function paymentBackendEnabled(): boolean {
  return sharedPaymentBackendReady(Deno.env.toObject());
}

export function binanceEnabled(): boolean {
  return binanceBillingReady(Deno.env.toObject());
}

export function payHeroEnabled(): boolean {
  const settings = Deno.env.toObject();
  return Deno.env.get("PAYHERO_ENABLED") === "true"
    && paymentBackendEnabled()
    && payHeroBillingReady(settings);
}

export function databaseEnvironment() {
  const url = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "");
  const key = Deno.env.get("BILLING_SERVICE_ROLE_KEY");
  const pepper = Deno.env.get("RECEIPT_HASH_SECRET");
  if (!url || !key || !pepper) throw new Error("SERVER_CONFIGURATION");
  return { url, key, pepper };
}

export function environment() {
  const { url, key, pepper } = databaseEnvironment();
  const paymentAddress = Deno.env.get("DEPOSIT_ADDRESS");
  const usdtContract = Deno.env.get("USDT_TRC20_CONTRACT");
  if (!paymentAddress || !usdtContract) throw new Error("SERVER_CONFIGURATION");
  return { url, key, paymentAddress, usdtContract, pepper };
}

export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const length = Number(request.headers.get("content-length") || "0");
  if (length > 4096) throw Object.assign(new Error("INVALID_REQUEST"), { status: 400 });
  let body: unknown;
  try { body = await request.json(); } catch { throw Object.assign(new Error("INVALID_REQUEST"), { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw Object.assign(new Error("INVALID_REQUEST"), { status: 400 });
  return body as Record<string, unknown>;
}

export async function digest(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function receiptCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `IEA-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export async function receiptHash(code: string, pepper = databaseEnvironment().pepper): Promise<string> {
  return await digest(`${pepper}:${code.trim().toUpperCase()}`);
}

export async function clientHash(request: Request): Promise<string> {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return await digest(forwarded);
}

export async function callRpc(name: string, args: Record<string, unknown>): Promise<any> {
  const { url, key } = databaseEnvironment();
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", "content-profile": "billing", "accept-profile": "billing" },
    body: JSON.stringify(args),
  });
  if (!response.ok) throw Object.assign(new Error("DATABASE_ERROR"), { detail: await response.text(), status: response.status });
  return await response.json();
}

export async function db(path: string, init: RequestInit = {}): Promise<any> {
  const { url, key } = databaseEnvironment();
  const headers = new Headers(init.headers);
  headers.set("apikey", key);
  headers.set("authorization", `Bearer ${key}`);
  headers.set("content-type", "application/json");
  headers.set("accept-profile", "billing");
  if (init.method && init.method !== "GET") headers.set("content-profile", "billing");
  const response = await fetch(`${url}/rest/v1/${path}`, { ...init, headers });
  if (!response.ok) throw Object.assign(new Error("DATABASE_ERROR"), { detail: await response.text(), status: response.status });
  return response.status === 204 ? null : await response.json();
}

export async function limited(request: Request, bucket: string, limit = 8, windowSeconds = 900): Promise<boolean> {
  const key = await digest(`${bucket}:${await clientHash(request)}`);
  return Boolean(await callRpc("consume_rate_limit", { p_key_hash: key, p_limit: limit, p_window_seconds: windowSeconds }));
}

export function validOrderId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function findOrder(id: string) {
  const rows = await db(`orders?id=eq.${encodeURIComponent(id)}&select=*`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function findPayheroOrder(id: string) {
  const rows = await db(`payhero_orders?id=eq.${encodeURIComponent(id)}&select=id,plan,amount_kes,status,provider,provider_reference,checkout_request_id,raw_callback,created_at,expires_at,subscription_id,receipt_hash,issue_receipt`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function findSubscription(code: unknown) {
  if (typeof code !== "string" || code.length < 20 || code.length > 100) return null;
  const hash = await receiptHash(code);
  const rows = await db(`subscriptions?receipt_hash=eq.${hash}&select=id,expires_at`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function tronTransfer(txid: string | undefined, order: any) {
  const { paymentAddress, usdtContract } = environment();
  const key = Deno.env.get("TRONGRID_API_KEY");
  if (!key) throw new Error("TRONGRID_CONFIGURATION");
  const base = "https://api.trongrid.io";
  let url = `${base}/v1/accounts/${encodeURIComponent(paymentAddress)}/transactions/trc20?only_confirmed=false&limit=200&order_by=block_timestamp,desc`;
  let candidates: any[] = [];
  for (let page = 0; page < 6 && url; page += 1) {
    const response = await fetch(url, { headers: { "TRON-PRO-API-KEY": key, accept: "application/json" } });
    if (!response.ok) throw new Error("TRONGRID_ERROR");
    const body = await response.json();
    if (!Array.isArray(body.data)) throw new Error("TRONGRID_ERROR");
    candidates.push(...body.data);
    if (txid && candidates.some((item: any) => String(item.transaction_id || "").toLowerCase() === txid.toLowerCase())) break;
    url = body.meta?.fingerprint
      ? `${base}/v1/accounts/${encodeURIComponent(paymentAddress)}/transactions/trc20?only_confirmed=false&limit=200&order_by=block_timestamp,desc&fingerprint=${encodeURIComponent(body.meta.fingerprint)}`
      : "";
  }
  return selectTronGridTransfer({ data: candidates, txid, order, paymentAddress, usdtContract });
}

export function safeErrorCode(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  return /^[A-Z_]{3,40}$/.test(code) ? code : "INTERNAL_ERROR";
}
