import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyTransfer,
  extendedExpiry,
  isValidTronAddress,
  insertWithUniqueAmount,
  verifySolidifiedTransfer,
} from "../supabase/functions/_shared/billing-core.mjs";

const NOW = Date.parse("2026-12-02T08:00:00.000Z");
const ADDRESS = "TRecipientAddress";
const CONTRACT = "TUsdtContract";
const ORDER = {
  created_at: new Date(NOW - 60_000).toISOString(),
  expires_at: new Date(NOW + 3_540_000).toISOString(),
  exact_amount: "50.037",
};

test("TRON address is valid Base58Check and changes fail checksum validation", async () => {
  assert.equal(await isValidTronAddress("TPP26iUrsJmstHVGh38rHYBipo6drZvj9D"), true);
  assert.equal(await isValidTronAddress("TPP26iUrsJmstHVGh38rHYBipo6drZvj9E"), false);
  assert.equal(await isValidTronAddress("T0P26iUrsJmstHVGh38rHYBipo6drZvj9D"), false);
});

function transfer(overrides = {}) {
  return {
    transaction_id: "a".repeat(64),
    type: "Transfer",
    token_info: { address: CONTRACT, decimals: 6 },
    to: ADDRESS,
    value: "50037000",
    block_timestamp: NOW,
    confirmed: true,
    ...overrides,
  };
}

function verify(item = transfer(), options = {}) {
  return verifySolidifiedTransfer({
    transfer: item, order: ORDER, paymentAddress: ADDRESS, usdtContract: CONTRACT,
    getReceipt: async () => true, now: NOW, ...options,
  });
}

test("payment accepts exact official USDT transfer to the configured recipient", async () => {
  const result = await verify();
  assert.equal(result.ok, true);
  assert.equal(result.txid, "a".repeat(64));
});

test("payment rejects a different token contract", async () => {
  assert.deepEqual(await verify(transfer({ token_info: { address: "TWrongToken", decimals: 6 } })), { ok: false, code: "WRONG_TOKEN" });
});

test("payment rejects the wrong recipient", async () => {
  assert.deepEqual(await verify(transfer({ to: "TOtherAddress" })), { ok: false, code: "WRONG_RECIPIENT" });
});

test("payment rejects a different received amount", async () => {
  assert.deepEqual(await verify(transfer({ value: "50036000" })), { ok: false, code: "WRONG_AMOUNT" });
});

test("payment rejects a transfer whose block time is outside the order window", async () => {
  assert.deepEqual(await verify(transfer({ block_timestamp: Date.parse(ORDER.expires_at) })), { ok: false, code: "PAYMENT_TIME_INVALID" });
});

test("payment accepts a transfer solidified after expiry when its block time was within the order window", async () => {
  const result = await verify(transfer(), { now: Date.parse(ORDER.expires_at) + 1000 });
  assert.equal(result.ok, true);
});

test("payment rejects a TXID already recorded on another order", async () => {
  const result = await verify(transfer(), { usedTxids: new Set(["a".repeat(64)]) });
  assert.deepEqual(result, { ok: false, code: "TXID_USED" });
});

test("payment remains pending until the transaction is solidified", async () => {
  const result = await verifySolidifiedTransfer({
    transfer: transfer({ confirmed: false }), order: ORDER, paymentAddress: ADDRESS, usdtContract: CONTRACT,
    getReceipt: async () => null, now: NOW,
  });
  assert.deepEqual(result, { ok: false, code: "UNCONFIRMED" });
});

test("TronGrid failures are surfaced as payment API errors", async () => {
  const result = await verifySolidifiedTransfer({
    transfer: transfer(), order: ORDER, paymentAddress: ADDRESS, usdtContract: CONTRACT,
    getReceipt: async () => { throw new Error("network down"); }, now: NOW,
  });
  assert.deepEqual(result, { ok: false, code: "TRONGRID_ERROR" });
});

test("unique amount selection retries a database collision", async () => {
  const suffixes = [37, 37, 38];
  const amounts = [];
  const result = await insertWithUniqueAmount({
    price: 50, attempts: 4,
    pickSuffix: () => suffixes.shift(),
    create: async (amount) => {
      amounts.push(amount);
      if (amount === "50.037") throw Object.assign(new Error("duplicate"), { collision: true });
      return { amount };
    },
    isCollision: (error) => error.collision === true,
  });
  assert.deepEqual(amounts, ["50.037", "50.038"]);
  assert.deepEqual(result, { amount: "50.038" });
});

test("active subscription time extends from the existing expiry", () => {
  assert.equal(extendedExpiry(new Date(NOW + 5 * 86400000).toISOString(), NOW, 30), new Date(NOW + 35 * 86400000).toISOString());
});

test("expired subscription time extends from now", () => {
  assert.equal(extendedExpiry(new Date(NOW - 5 * 86400000).toISOString(), NOW, 365), new Date(NOW + 365 * 86400000).toISOString());
});
