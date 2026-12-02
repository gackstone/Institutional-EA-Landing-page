(function () {
  "use strict";

  const API = window.IEABillingConfig;
  const STORAGE_KEY = "IEA_RECEIPT_CODE";
  const PENDING_KEY = "IEA_PENDING_ORDER";
  let config = null;
  let selectedPlan = "monthly";
  let selectedPaymentMethod = "usdt-trc20";
  let pending = null;
  let countdownTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function localTestMode() {
    return window.IEABillingTestMode === true && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  }

  function mockRequest(name, body) {
    const override = window.IEABillingLocalOverride;
    if (name === "billing-config") return Promise.resolve({
      enabled: true, paymentAddress: override.address, usdtTrc20Contract: override.usdtContract, testMode: true,
      pricesKes: { monthly: 1200, annual: 7200 },
    });
    if (name === "create-mobile-order") return Promise.resolve({ orderId: crypto.randomUUID(), plan: body.plan,
      amountKes: body.plan === "annual" ? 7200 : 1200, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      receiptCode: "MOCK-RECEIPT-ONLY", phoneNumber: body.phoneNumber });
    if (name === "create-order") {
      if (body.paymentMethod !== "usdt-trc20") return Promise.resolve({ code: "INVALID_PAYMENT_METHOD" });
      const price = body.plan === "annual" ? 300 : 50;
      const now = Date.now();
      return Promise.resolve({
        orderId: crypto.randomUUID(), plan: body.plan, priceUsdt: price, exactAmount: `${price}.037`,
        createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 30 * 60_000).toISOString(),
        receiptCode: "MOCK-RECEIPT-ONLY",
      });
    }
    if (name === "check-payment") {
      const scenario = $("#test-status-scenario")?.value || "pending";
      const codes = {
        pending: "PENDING", confirmed: "PAYMENT_CONFIRMED", expired: "ORDER_EXPIRED",
        "wrong-amount": "WRONG_AMOUNT", "wrong-token": "WRONG_TOKEN", "txid-used": "TXID_USED",
      };
      const code = codes[scenario] || "PENDING";
      return Promise.resolve(code === "PAYMENT_CONFIRMED"
        ? { code, expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(), receiptCode: "MOCK-RECEIPT-ONLY" }
        : { code });
    }
    if (name === "payhero-status") {
      const scenario = $("#test-payhero-scenario")?.value || "pending";
      if (scenario === "confirmed") return Promise.resolve({ code: "PAYMENT_CONFIRMED", expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(), receiptCode: "MOCK-RECEIPT-ONLY" });
      if (scenario === "failed") return Promise.resolve({ code: "PAYMENT_FAILED" });
      if (scenario === "cancelled") return Promise.resolve({ code: "PAYMENT_CANCELLED" });
      if (scenario === "timeout") return Promise.resolve({ code: "ORDER_EXPIRED" });
      return Promise.resolve({ code: "PENDING" });
    }
    if (name === "get-download") return Promise.resolve({ code: "DOWNLOAD_UNAVAILABLE" });
    if (name === "restore") return Promise.resolve({ code: "RECEIPT_NOT_FOUND" });
    if (name === "subscription-status") return Promise.resolve({ code: "RECEIPT_NOT_FOUND" });
    return Promise.resolve({ code: "API_ERROR" });
  }

  function setText(selector, value) {
    const element = $(selector);
    if (element) element.textContent = value;
  }

  function show(view) {
    ["#pricing-view", "#checkout-view", "#payment-view", "#mobile-payment-view", "#receipt-view", "#payments-closed"].forEach((selector) => {
      const section = $(selector);
      if (section) section.hidden = selector !== view;
    });
  }

  function formatExpiry(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });
  }

  function supportUrl(orderId) {
    const message = `I need help with Institutional EA payment order ${orderId || "(order not created)"}.`;
    return `https://wa.me/254712052104?text=${encodeURIComponent(message)}`;
  }

  async function request(name, body, method = "POST") {
    if (localTestMode()) return mockRequest(name, body || {});
    const headers = { apikey: API.supabaseAnonKey };
    if (method === "POST") headers["content-type"] = "application/json";
    const response = await fetch(`${API.functionBase}/${name}`, {
      method, headers, ...(method === "POST" ? { body: JSON.stringify(body || {}) } : {}),
      cache: "no-store",
    });
    let result;
    try { result = await response.json(); } catch { result = { code: "API_ERROR" }; }
    if (!response.ok && !result.code) result.code = "API_ERROR";
    return result;
  }

  async function loadConfig() {
    await (window.IEABillingLocalModeReady || Promise.resolve(false));
    if (localTestMode()) {
      const data = await request("billing-config", null, "GET");
      config = data;
      return data;
    }
    if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      return { enabled: false, unavailable: true };
    }
    if (!API || !API.functionBase || API.functionBase.includes("YOUR_PROJECT")) return { enabled: false, unavailable: true };
    try {
      const data = await request("billing-config", null, "GET");
      if (typeof data.enabled !== "boolean") throw new Error("INVALID_CONFIG");
      config = data;
      return data;
    } catch (_) {
      return { enabled: false, unavailable: true };
    }
  }

  window.IEABillingReady = loadConfig().then((data) => {
    window.IEAPaywall = data.unavailable ? true : data.enabled;
    return data;
  });

  function showError(target, code, orderId) {
    const messages = {
      PAYMENTS_CLOSED: "Payments are not available yet.", RATE_LIMITED: "Too many attempts. Please wait a little and try again.",
      INVALID_PLAN: "Choose one of the listed plans and try again.", INVALID_EMAIL: "Check the email address or leave it blank.",
      ORDER_EXPIRED: "This order has expired. Create a new order to continue.", PENDING: "Payment is still pending. Once the TRON transfer is confirmed, check again.",
      TX_NOT_FOUND: "That TXID was not found as a USDT transfer to this address. Check the transaction and try again.",
      WRONG_AMOUNT: "Wrong amount. The Tron transfer must match the exact amount for this order.",
      WRONG_NETWORK: "Wrong network. Only USDT on Tron (TRC20) is accepted.",
      WRONG_TOKEN: "Wrong network or token. Only USDT on Tron (TRC20) is accepted.", WRONG_RECIPIENT: "This transaction was not sent to the payment address for this order.",
      PAYMENT_TIME_INVALID: "This transfer is outside the order's valid payment time.", UNCONFIRMED: "The transaction is not yet solidified on TRON. Check again shortly.",
      TRANSACTION_FAILED: "The TRON transaction did not complete successfully.", TXID_USED: "This transaction ID has already been used for another order.",
      RECEIPT_NOT_FOUND: "We could not find a subscription for that receipt code.", RECEIPT_CODE_MISMATCH: "The saved receipt code does not match this order. Restore with your existing code or contact support.",
      SUBSCRIPTION_EXPIRED: "This subscription has expired. Restore access or renew to continue.", DOWNLOAD_UNAVAILABLE: "The download is temporarily unavailable. Please try again or contact support.",
      TRONGRID_ERROR: "The TRON payment service could not be reached. Try again shortly.", API_ERROR: "The service could not complete that request. Try again shortly.",
      INTERNAL_ERROR: "The service could not complete that request. Try again shortly.",
      INVALID_TXID: "Enter the 64-character transaction ID (TXID) from your wallet.",
      INVALID_PAYMENT_METHOD: "Choose USDT (TRC20) to continue.",
      INVALID_PHONE: "Enter a valid Kenyan mobile number, such as 0712345678.", PAYMENT_FAILED: "M-Pesa did not complete. Check the PIN prompt or try again with your M-Pesa account.",
      PAYMENT_CANCELLED: "You cancelled the M-Pesa prompt. Start a new checkout when you are ready.", STATUS_UNVERIFIED: "We could not confirm the amount and order reference yet. Your subscription has not been activated; check again shortly.",
      BILLING_CONFIGURATION: "Payment configuration is unavailable. Please contact support before sending any funds.",
      PAYHERO_ERROR: "M-Pesa status is temporarily unavailable. We have not activated a subscription; please check again shortly.",
    };
    const element = typeof target === "string" ? $(target) : target;
    if (!element) return;
    element.textContent = messages[code] || "We could not complete that request. Please try again.";
    const link = $("#order-support");
    if (link) {
      link.href = supportUrl(orderId || pending?.orderId);
      link.hidden = false;
    }
  }

  function storePending(order) {
    pending = order;
    localStorage.setItem(PENDING_KEY, JSON.stringify(order));
  }

  function readPending() {
    try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); } catch (_) { pending = null; }
  }

  function renderPayment(order) {
    pending = order;
    show("#payment-view");
    setText("#exact-amount", Number(order.exactAmount).toFixed(3));
    setText("#order-id", order.orderId);
    $("#payment-address").value = config.paymentAddress;
    renderAddress(config.paymentAddress);
    setText("#payment-plan", order.plan === "annual" ? "Annual · 300 USDT · 365 days" : "Monthly · 50 USDT · 30 days");
    $("#order-support").href = supportUrl(order.orderId);
    $("#payment-status").textContent = "Waiting for payment. After sending, enter the transaction ID (TXID) and verify it.";
    const canvas = $("#payment-qr");
    if (window.IEAQRCode?.toCanvas) {
      window.IEAQRCode.toCanvas(canvas, config.paymentAddress, { width: 240, margin: 2, errorCorrectionLevel: "M" })
        .catch(() => showError("#payment-status", "API_ERROR", order.orderId));
    } else showError("#payment-status", "API_ERROR", order.orderId);
    if (localTestMode()) {
      $("#test-status-tools").hidden = false;
      $("#test-status-scenario").value = "pending";
      $("#payment-txid").value = "a".repeat(64);
    }
    if (countdownTimer) clearInterval(countdownTimer);
    const update = () => {
      const remaining = Date.parse(order.expiresAt) - Date.now();
      if (remaining <= 0) {
        clearInterval(countdownTimer);
        setText("#order-countdown", "Expired");
        $("#payment-status").textContent = "This order has expired. Create a new order to continue.";
        return;
      }
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      setText("#order-countdown", `${mins}:${String(secs).padStart(2, "0")}`);
    };
    update();
    countdownTimer = setInterval(update, 1000);
  }

  function renderAddress(address) {
    const prefix = $("#address-prefix");
    const middle = $("#address-middle");
    const suffix = $("#address-suffix");
    if (!prefix || !middle || !suffix) return;
    prefix.textContent = address.slice(0, 6);
    suffix.textContent = address.slice(-6);
    middle.textContent = (address.slice(6, -6).match(/.{1,4}/g) || []).join(" ");
  }

  function showReceipt(result, code, isNew) {
    if (code) localStorage.setItem(STORAGE_KEY, code);
    localStorage.removeItem(PENDING_KEY);
    pending = null;
    if (countdownTimer) clearInterval(countdownTimer);
    show("#receipt-view");
    $("#receipt-expiry").dateTime = result.expiresAt;
    setText("#receipt-expiry", formatExpiry(result.expiresAt));
    $("#receipt-code-panel").hidden = !isNew;
    setText("#receipt-code", isNew ? code : "");
    download(code, "#download-status", false);
  }

  async function download(code, statusSelector, goToPricingOnFailure = true) {
    if (!code) {
      if (statusSelector) showError(statusSelector, "RECEIPT_NOT_FOUND");
      if (goToPricingOnFailure) window.location.href = "pricing.html";
      return false;
    }
    try {
      const result = await request("get-download", { receiptCode: code });
      if (result.url) {
        window.location.assign(result.url);
        return true;
      }
      if (statusSelector) showError(statusSelector, result.code, pending?.orderId);
      if (goToPricingOnFailure) window.location.href = "pricing.html";
      return false;
    } catch (_) {
      if (statusSelector) showError(statusSelector, "API_ERROR", pending?.orderId);
      return false;
    }
  }

  function openCheckout(plan) {
    selectedPlan = plan;
    selectedPaymentMethod = "usdt-trc20";
    const method = $('input[name="paymentMethod"][value="usdt-trc20"]');
    if (method) method.checked = true;
    $$(".payment-method-card").forEach((card) => card.classList.toggle("is-selected", Boolean($("input:checked", card))));
    show("#checkout-view");
    updatePlanSummary();
    $("#order-error").textContent = "";
  }

  function updatePlanSummary() {
    const annual = selectedPlan === "annual";
    const planName = annual ? "Annual" : "Monthly";
    const days = annual ? 365 : 30;
    const usdt = annual ? 300 : 50;
    const kes = config?.pricesKes?.[selectedPlan];
    const price = selectedPaymentMethod === "mobile-money" && Number.isFinite(Number(kes))
      ? `KES ${Number(kes).toLocaleString()}` : `${usdt} USDT`;
    setText("#selected-plan", `${planName} · ${price} · ${days} days`);
  }

  async function createOrder(event) {
    event.preventDefault();
    if (selectedPaymentMethod === "card") return showError("#order-error", "INVALID_PAYMENT_METHOD");
    const button = $("#create-order-form button[type=submit]");
    button.disabled = true;
    try {
      const receipt = localStorage.getItem(STORAGE_KEY) || "";
      const email = $("#order-email").value.trim();
      if (selectedPaymentMethod === "mobile-money") {
        const phoneNumber = $("#mobile-phone").value.trim();
        const customerName = $("#mobile-name").value.trim();
        const result = await request("create-mobile-order", { plan: selectedPlan, phoneNumber, customerName, email, receiptCode: receipt });
        if (!result.orderId) return showError("#order-error", result.code || "API_ERROR");
        const record = { orderId: result.orderId, plan: result.plan, amountKes: result.amountKes, phoneNumber,
          expiresAt: result.expiresAt, receiptCode: result.receiptCode || receipt, method: "mobile-money" };
        storePending(record);
        show("#mobile-payment-view");
        $("#test-payhero-tools").hidden = !localTestMode();
        setText("#mobile-payment-phone", phoneNumber);
        setText("#mobile-payment-amount", `KES ${Number(result.amountKes).toLocaleString()}`);
        setText("#mobile-payment-status", "Waiting for M-Pesa confirmation…");
        if (localTestMode()) $("#test-payhero-scenario").value = "pending";
        startMobilePolling(record);
        return;
      }
      if (selectedPaymentMethod !== "usdt-trc20") return showError("#order-error", "INVALID_PAYMENT_METHOD");
      const result = await request("create-order", { plan: selectedPlan, paymentMethod: selectedPaymentMethod, email, receiptCode: receipt });
      if (!result.orderId) return showError("#order-error", result.code || "API_ERROR");
      const record = {
        orderId: result.orderId, plan: result.plan, exactAmount: result.exactAmount,
        createdAt: result.createdAt, expiresAt: result.expiresAt, receiptCode: result.receiptCode || receipt,
      };
      storePending(record);
      renderPayment(record);
      $("#order-support").hidden = false;
      $("#order-support").href = supportUrl(record.orderId);
    } catch (_) {
      showError("#order-error", "API_ERROR");
    } finally {
      button.disabled = false;
    }
  }

  let mobilePollTimer = null;
  let mobileCountdownTimer = null;
  function startMobilePolling(order) {
    if (mobilePollTimer) clearInterval(mobilePollTimer);
    if (mobileCountdownTimer) clearInterval(mobileCountdownTimer);
    const updateCountdown = () => {
      const remaining = Date.parse(order.expiresAt) - Date.now();
      if (remaining <= 0) {
        clearInterval(mobileCountdownTimer); clearInterval(mobilePollTimer);
        showError("#mobile-payment-status", "ORDER_EXPIRED", order.orderId);
        return false;
      }
      setText("#mobile-order-countdown", `${Math.floor(remaining / 60000)}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}`);
      return true;
    };
    const poll = async () => {
      if (!updateCountdown()) return;
      try {
        const result = await request("payhero-status", { orderId: order.orderId, receiptCode: order.receiptCode || "" });
        if (result.code === "PAYMENT_CONFIRMED") {
          clearInterval(mobilePollTimer); clearInterval(mobileCountdownTimer);
          showReceipt(result, result.receiptCode || order.receiptCode, Boolean(result.receiptCode));
        } else if (["PAYMENT_FAILED", "PAYMENT_CANCELLED", "ORDER_EXPIRED", "STATUS_UNVERIFIED"].includes(result.code)) {
          clearInterval(mobilePollTimer); clearInterval(mobileCountdownTimer);
          showError("#mobile-payment-status", result.code, order.orderId);
        } else setText("#mobile-payment-status", "Waiting for M-Pesa confirmation…");
      } catch (_) { setText("#mobile-payment-status", "Still checking the payment status…"); }
    };
    updateCountdown(); poll();
    mobilePollTimer = setInterval(poll, 5000);
    mobileCountdownTimer = setInterval(updateCountdown, 1000);
  }

  async function checkPayment(event) {
    event.preventDefault();
    if (!pending) readPending();
    if (!pending) return showError("#payment-status", "ORDER_NOT_FOUND");
    const txid = $("#payment-txid").value.trim();
    if (!/^[a-fA-F0-9]{64}$/.test(txid)) return showError("#payment-status", "INVALID_TXID", pending.orderId);
    const button = $("#confirm-payment-form button[type=submit]");
    button.disabled = true;
    $("#payment-status").textContent = "Verifying the transaction on Tron…";
    try {
      const result = await request("check-payment", { orderId: pending.orderId, txid, receiptCode: pending.receiptCode || "" });
      if (result.code === "PAYMENT_CONFIRMED") {
        const code = result.receiptCode || pending.receiptCode || localStorage.getItem(STORAGE_KEY);
        showReceipt(result, code, Boolean(result.receiptCode));
      } else if (result.code === "ALREADY_PAID") {
        $("#payment-status").textContent = "This order is marked paid. Restore access with your receipt code to download.";
      } else showError("#payment-status", result.code || "API_ERROR", pending.orderId);
    } catch (_) {
      showError("#payment-status", "API_ERROR", pending.orderId);
    } finally {
      button.disabled = false;
    }
  }

  async function restore(event) {
    if (event) event.preventDefault();
    const code = $("#restore-code").value.trim() || localStorage.getItem(STORAGE_KEY) || "";
    const status = $("#restore-result");
    status.textContent = "Checking receipt code…";
    try {
      const result = await request("restore", { receiptCode: code });
      if (!result.expiresAt) return showError(status, result.code || "RECEIPT_NOT_FOUND");
      localStorage.setItem(STORAGE_KEY, code);
      const panel = $("#restore-success");
      panel.hidden = false;
      setText("[data-subscription-status]", result.status);
      const expiry = $("[data-subscription-expiry]");
      expiry.dateTime = result.expiresAt;
      expiry.textContent = formatExpiry(result.expiresAt);
      status.textContent = "";
      panel.dataset.active = String(result.status === "active");
    } catch (_) {
      showError(status, "API_ERROR");
    }
  }

  async function handleWindowsClick(event) {
    const button = event.target.closest('[data-link="windows"]');
    if (!button || !config?.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const code = localStorage.getItem(STORAGE_KEY);
    if (!code) {
      window.location.href = "pricing.html";
      return;
    }
    await download(code, "#release-status", true);
  }

  function initLanding() {
    window.IEABillingReady.then((data) => {
      // Fail closed if the server setting cannot be reached.
      window.IEAPaywall = data.unavailable ? true : data.enabled;
      if (data.enabled) {
        document.addEventListener("click", handleWindowsClick, true);
        $$('[data-link="windows"]').forEach((link) => {
          link.href = "pricing.html";
          link.removeAttribute("target");
          link.removeAttribute("rel");
          link.removeAttribute("download");
          link.removeAttribute("aria-disabled");
          link.removeAttribute("tabindex");
          link.classList.remove("is-disabled", "is-loading");
        });
        $$('[data-pricing-link]').forEach((link) => {
          link.href = link.dataset.pricingPath || "pricing.html";
          link.hidden = false;
        });
      } else if (data.unavailable) {
        document.addEventListener("click", (event) => {
          if (!event.target.closest('[data-link="windows"]')) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          window.location.href = "pricing.html";
        }, true);
      }
      document.documentElement.dataset.billingReady = "true";
    });
  }

  function initPricing() {
    window.IEABillingReady.then((data) => {
      if (!data.enabled) {
        show("#payments-closed");
        return;
      }
      if (data.testMode && localTestMode()) $("#local-test-banner").hidden = false;
      show("#pricing-view");
      if (data.unavailable || !data.paymentAddress) {
        showError("#restore-result", "API_ERROR");
        return;
      }
      readPending();
      const receipt = localStorage.getItem(STORAGE_KEY);
      if (receipt) $("#restore-code").value = receipt;
      if (pending?.method === "mobile-money" && Date.parse(pending.expiresAt) > Date.now()) {
        show("#mobile-payment-view");
        $("#test-payhero-tools").hidden = !localTestMode();
        setText("#mobile-payment-phone", pending.phoneNumber);
        setText("#mobile-payment-amount", `KES ${Number(pending.amountKes).toLocaleString()}`);
        startMobilePolling(pending);
      } else if (pending && pending.orderId && Date.parse(pending.expiresAt) > Date.now()) renderPayment(pending);
      const params = new URLSearchParams(window.location.search);
      if (params.get("plan") === "annual" || params.get("plan") === "monthly") openCheckout(params.get("plan"));
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if ($("#pricing-view")) initPricing();
    if ($("#restore-form")) $("#restore-form").addEventListener("submit", restore);
    if ($("#create-order-form")) $("#create-order-form").addEventListener("submit", createOrder);
    if ($("#confirm-payment-form")) $("#confirm-payment-form").addEventListener("submit", checkPayment);
    $$('[data-cancel-mobile]').forEach((button) => button.addEventListener("click", () => {
      if (mobilePollTimer) clearInterval(mobilePollTimer);
      if (mobileCountdownTimer) clearInterval(mobileCountdownTimer);
      localStorage.removeItem(PENDING_KEY); pending = null; show("#pricing-view");
    }));
    $$('input[name="paymentMethod"]').forEach((input) => input.addEventListener("change", () => {
      if (input.disabled) return;
      selectedPaymentMethod = input.value;
      $$(".payment-method-card").forEach((card) => card.classList.toggle("is-selected", Boolean($("input:checked", card))));
      const mobile = selectedPaymentMethod === "mobile-money";
      $("#mobile-fields").hidden = !mobile;
      $("#mobile-phone").required = mobile;
      updatePlanSummary();
    }));
    if ($("#test-status-scenario")) $("#test-status-scenario").addEventListener("change", () => {
      const starts = { pending: "a", confirmed: "a", expired: "e", "wrong-amount": "b", "wrong-token": "c", "txid-used": "d" };
      $("#payment-txid").value = (starts[$("#test-status-scenario").value] || "a").repeat(64);
    });
    $$('[data-select-plan]').forEach((button) => button.addEventListener("click", () => openCheckout(button.dataset.selectPlan)));
    $$('[data-back-pricing]').forEach((button) => button.addEventListener("click", () => show("#pricing-view")));
    $$('[data-renew]').forEach((button) => button.addEventListener("click", () => {
      if ($( "#restore-code") && $("#restore-code").value.trim()) localStorage.setItem(STORAGE_KEY, $("#restore-code").value.trim());
      show("#pricing-view");
    }));
    $$('[data-download]').forEach((button) => button.addEventListener("click", () => {
      const code = localStorage.getItem(STORAGE_KEY) || $("#restore-code")?.value.trim();
      download(code, "#download-status", false);
    }));
    if ($("[data-copy-address]")) $("[data-copy-address]").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#payment-address").value); $("[data-copy-address]").textContent = "Copied"; }
      catch (_) {
        const field = document.createElement("textarea");
        field.value = $("#payment-address").value;
        document.body.append(field); field.select(); document.execCommand("copy"); field.remove();
      }
    });
    if ($("[data-copy-receipt]")) $("[data-copy-receipt]").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#receipt-code").textContent); $("[data-copy-receipt]").textContent = "Copied"; }
      catch (_) { window.getSelection()?.selectAllChildren($("#receipt-code")); }
    });
    initLanding();
  });
})();
