/* Small deterministic billing rules shared by Supabase Edge Functions and tests. */
export const PLANS = Object.freeze({
  monthly: Object.freeze({ price: 50, days: 30 }),
  annual: Object.freeze({ price: 300, days: 365 }),
});
export const BINANCE_TRC20_ADDRESS = "TPP26iUrsJmstHVGh38rHYBipo6drZvj9D";
export const TRON_USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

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
  // New sb_secret keys are API keys, not JWTs. Legacy service-role keys are JWTs.
  if (!key.startsWith("sb_")) headers.authorization = `Bearer ${key}`;
  return headers;
}

export function paymentBackendReady(settings) {
  return Boolean(settings?.SUPABASE_URL && supabaseSecretKey(settings) && settings?.RECEIPT_HASH_SECRET);
}

export function binanceBillingMissingSettings(settings) {
  const missing = [];
  if (!paymentBackendReady(settings)) missing.push("BILLING_BACKEND_CONFIGURATION");
  if (!settings?.TRONGRID_API_KEY) missing.push("TRONGRID_API_KEY");
  if (settings?.BINANCE_USDT_ENABLED === "false") missing.push("BINANCE_USDT_DISABLED");
  if (settings?.DEPOSIT_ADDRESS !== BINANCE_TRC20_ADDRESS) missing.push("DEPOSIT_ADDRESS_MISMATCH");
  if (settings?.USDT_TRC20_CONTRACT !== TRON_USDT_CONTRACT) missing.push("USDT_TRC20_CONTRACT_MISMATCH");
  return missing;
}

export function binanceBillingReady(settings) {
  return binanceBillingMissingSettings(settings).length === 0;
}

export function exactAmount(price, suffix) {
  if (!Number.isInteger(price) || !Number.isInteger(suffix) || suffix < 1 || suffix > 999) {
    throw new RangeError("Invalid price suffix");
  }
  return `${price}.${String(suffix).padStart(3, "0")}`;
}

export function selectTronGridTransfer({ data, txid, order, paymentAddress, usdtContract }) {
  if (!Array.isArray(data)) return { code: "TRONGRID_ERROR" };
  const expectedTxid = String(txid || "").toLowerCase();
  const transfer = expectedTxid
    ? data.find((item) => String(item?.transaction_id || "").toLowerCase() === expectedTxid)
    : data.find((item) => {
      const timestamp = Number(item?.block_timestamp);
      const decimals = Number(item?.token_info?.decimals ?? 6);
      const value = Number(item?.value);
      return item?.type === "Transfer" && item?.token_info?.address === usdtContract && item?.to === paymentAddress
        && Number.isFinite(timestamp) && timestamp >= Date.parse(order.created_at) && timestamp < Date.parse(order.expires_at)
        && Number.isInteger(value) && value === Math.round(Number(order.exact_amount) * (10 ** decimals));
    });
  if (!transfer) return { code: expectedTxid ? "TX_NOT_FOUND" : "PENDING" };
  const id = String(transfer.transaction_id || "").toLowerCase();
  return /^[a-f0-9]{64}$/.test(id) ? { transfer, id } : { code: "TX_NOT_FOUND" };
}

export async function isValidTronAddress(address) {
  if (typeof address !== "string" || address.length !== 34 || !address.startsWith("T")) return false;
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let value = 0n;
  for (const character of address) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) return false;
    value = value * 58n + BigInt(digit);
  }
  let hex = value.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  const leadingZeroes = address.match(/^1*/)?.[0].length || 0;
  const decoded = new Uint8Array(leadingZeroes + hex.length / 2);
  for (let i = 0; i < hex.length / 2; i += 1) decoded[decoded.length - hex.length / 2 + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  if (decoded.length !== 25 || decoded[0] !== 0x41) return false;
  const payload = decoded.slice(0, 21);
  const first = await crypto.subtle.digest("SHA-256", payload);
  const second = new Uint8Array(await crypto.subtle.digest("SHA-256", first));
  return decoded.slice(21).every((byte, index) => byte === second[index]);
}

export function classifyTransfer({ transfer, order, paymentAddress, usdtContract, now = Date.now(), usedTxids = new Set() }) {
  if (!Number.isFinite(Date.parse(order.expires_at)) || now >= Date.parse(order.expires_at)) {
    return { ok: false, code: "ORDER_EXPIRED" };
  }
  if (usedTxids.has(String(transfer?.transaction_id || transfer?.transactionId || "").toLowerCase())) {
    return { ok: false, code: "TXID_USED" };
  }
  const txid = String(transfer?.transaction_id || transfer?.transactionId || "").toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(txid)) return { ok: false, code: "TX_NOT_FOUND" };
  const timestamp = Number(transfer.block_timestamp ?? transfer.timestamp);
  if (!Number.isFinite(timestamp) || timestamp < Date.parse(order.created_at) || timestamp >= Date.parse(order.expires_at)) {
    return { ok: false, code: "PAYMENT_TIME_INVALID" };
  }
  if (transfer.type && transfer.type !== "Transfer") return { ok: false, code: "WRONG_TOKEN" };
  if (String(transfer.token_info?.address || transfer.contract_address || "") !== usdtContract) {
    return { ok: false, code: "WRONG_TOKEN" };
  }
  if (String(transfer.to || transfer.to_address || "") !== paymentAddress) {
    return { ok: false, code: "WRONG_RECIPIENT" };
  }
  if (String(transfer.confirmed) !== "true" && transfer.confirmed !== true) {
    return { ok: false, code: "UNCONFIRMED" };
  }
  const decimals = Number(transfer.token_info?.decimals ?? 6);
  const value = Number(transfer.value);
  const received = value / (10 ** decimals);
  const expected = Math.round(Number(order.exact_amount) * (10 ** decimals));
  if (!Number.isFinite(value) || !Number.isInteger(value) || value !== expected) {
    return { ok: false, code: "WRONG_AMOUNT" };
  }
  return { ok: true, txid, timestamp };
}

export function extendedExpiry(currentExpiry, now, days) {
  const prior = currentExpiry ? Date.parse(currentExpiry) : NaN;
  const start = Number.isFinite(prior) && prior > now ? prior : now;
  return new Date(start + days * 86400000).toISOString();
}

export async function insertWithUniqueAmount({ price, create, pickSuffix, isCollision, attempts = 16 }) {
  const tried = new Set();
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const suffix = pickSuffix();
    if (tried.has(suffix)) continue;
    tried.add(suffix);
    try {
      return await create(exactAmount(price, suffix));
    } catch (error) {
      if (!isCollision(error)) throw error;
    }
  }
  return null;
}

export async function verifySolidifiedTransfer({ transfer, order, paymentAddress, usdtContract, getReceipt, now = Date.now(), usedTxids = new Set() }) {
  const preliminary = classifyTransfer({
    transfer: { ...transfer, confirmed: true }, order, paymentAddress, usdtContract, now, usedTxids,
  });
  if (!preliminary.ok) return preliminary;
  let receipt;
  try { receipt = await getReceipt(preliminary.txid); }
  catch { return { ok: false, code: "TRONGRID_ERROR" }; }
  if (receipt === null) return { ok: false, code: "UNCONFIRMED" };
  if (receipt !== true) return { ok: false, code: "TRANSACTION_FAILED" };
  return preliminary;
}
