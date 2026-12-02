(function () {
  "use strict";

  const API = window.IEABillingConfig;
  const STORAGE_KEY = "IEA_RECEIPT_CODE";
  const PENDING_KEY = "IEA_PENDING_ORDER";
  let config = null;
  let selectedPlan = "monthly";
  let pending = null;
  let countdownTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function setText(selector, value) {
    const element = $(selector);
    if (element) element.textContent = value;
  }

  function show(view) {
    ["#pricing-view", "#checkout-view", "#payment-view", "#receipt-view", "#payments-closed"].forEach((selector) => {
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
      TX_NOT_FOUND: "That transaction was not found as a TRC20 payment to this address. Check the TXID, network, and recipient.",
      WRONG_AMOUNT: "The received amount does not match this order. Check the amount and exchange withdrawal fee.",
      WRONG_TOKEN: "This transaction is not USDT on the official TRON contract.", WRONG_RECIPIENT: "This transaction was not sent to the payment address for this order.",
      PAYMENT_TIME_INVALID: "This transfer is outside the order's valid payment time.", UNCONFIRMED: "The transaction is not yet solidified on TRON. Check again shortly.",
      TRANSACTION_FAILED: "The TRON transaction did not complete successfully.", TXID_USED: "This transaction ID has already been used for another order.",
      RECEIPT_NOT_FOUND: "We could not find a subscription for that receipt code.", RECEIPT_CODE_MISMATCH: "The saved receipt code does not match this order. Restore with your existing code or contact support.",
      SUBSCRIPTION_EXPIRED: "This subscription has expired. Restore access or renew to continue.", DOWNLOAD_UNAVAILABLE: "The download is temporarily unavailable. Please try again or contact support.",
      TRONGRID_ERROR: "The TRON payment service could not be reached. Try again shortly.", API_ERROR: "The service could not complete that request. Try again shortly.",
      INTERNAL_ERROR: "The service could not complete that request. Try again shortly.",
      BILLING_CONFIGURATION: "Payment configuration is unavailable. Please contact support before sending any funds.",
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
    $("#order-support").href = supportUrl(order.orderId);
    $("#payment-status").textContent = "Use the exact amount and TRON (TRC20) network shown above.";
    if (!window.QRCode) {
      showError("#payment-status", "API_ERROR", order.orderId);
    } else {
      const box = $("#payment-qr");
      box.replaceChildren();
      new window.QRCode(box, { text: config.paymentAddress, width: 216, height: 216, correctLevel: window.QRCode.CorrectLevel.M });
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
    show("#checkout-view");
    setText("#selected-plan", plan === "annual" ? "Annual · 300 USDT · 365 days" : "Monthly · 50 USDT · 30 days");
    $("#order-error").textContent = "";
  }

  async function createOrder(event) {
    event.preventDefault();
    const button = $("#create-order-form button[type=submit]");
    button.disabled = true;
    try {
      const receipt = localStorage.getItem(STORAGE_KEY) || "";
      const email = $("#order-email").value.trim();
      const result = await request("create-order", { plan: selectedPlan, email, receiptCode: receipt });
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

  async function checkPayment(event) {
    event.preventDefault();
    if (!pending) readPending();
    if (!pending) return showError("#payment-status", "ORDER_NOT_FOUND");
    const button = $("#confirm-payment-form button[type=submit]");
    button.disabled = true;
    $("#payment-status").textContent = "Checking the confirmed TRON transaction…";
    try {
      const txid = $("#payment-txid").value.trim();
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
      show("#pricing-view");
      if (data.unavailable || !data.paymentAddress) {
        showError("#restore-result", "API_ERROR");
        return;
      }
      readPending();
      const receipt = localStorage.getItem(STORAGE_KEY);
      if (receipt) $("#restore-code").value = receipt;
      if (pending && pending.orderId && Date.parse(pending.expiresAt) > Date.now()) renderPayment(pending);
      const params = new URLSearchParams(window.location.search);
      if (params.get("plan") === "annual" || params.get("plan") === "monthly") openCheckout(params.get("plan"));
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if ($("#pricing-view")) initPricing();
    if ($("#restore-form")) $("#restore-form").addEventListener("submit", restore);
    if ($("#create-order-form")) $("#create-order-form").addEventListener("submit", createOrder);
    if ($("#confirm-payment-form")) $("#confirm-payment-form").addEventListener("submit", checkPayment);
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
      catch (_) { $("#payment-address").select(); document.execCommand("copy"); }
    });
    if ($("[data-copy-receipt]")) $("[data-copy-receipt]").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#receipt-code").textContent); $("[data-copy-receipt]").textContent = "Copied"; }
      catch (_) { window.getSelection()?.selectAllChildren($("#receipt-code")); }
    });
    initLanding();
  });
})();
