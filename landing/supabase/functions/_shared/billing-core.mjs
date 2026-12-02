/* Small deterministic billing rules shared by Supabase Edge Functions and tests. */
export const PLANS = Object.freeze({
  monthly: Object.freeze({ price: 50, days: 30 }),
  annual: Object.freeze({ price: 300, days: 365 }),
});
export const BINANCE_TRC20_ADDRESS = "TPP26iUrsJmstHVGh38rHYBipo6drZvj9D";
export const TRON_USDT_CONTRACT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

export function paymentBackendReady(settings) {
  return ["SUPABASE_URL", "BILLING_SERVICE_ROLE_KEY", "RECEIPT_HASH_SECRET"]
    .every((name) => Boolean(settings?.[name]));
}

export function binanceBillingReady(settings) {
  return settings?.BINANCE_USDT_ENABLED !== "false" && paymentBackendReady(settings)
    && Boolean(settings?.TRONGRID_API_KEY)
    && settings?.DEPOSIT_ADDRESS === BINANCE_TRC20_ADDRESS
    && settings?.USDT_TRC20_CONTRACT === TRON_USDT_CONTRACT;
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
