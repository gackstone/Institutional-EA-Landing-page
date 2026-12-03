(() => {
  const PORTAL_ORIGIN = "https://portal.arcadefx.live";
  const PLAN_SLUGS = Object.freeze({
    monthly: "institutional-ea-pro-monthly",
    annual: "institutional-ea-pro-annual",
  });

  const checkoutLink = document.getElementById("secure-checkout-link");
  if (!checkoutLink) return;

  const redirectStatus = document.getElementById("checkout-redirect-status");

  const updateCheckoutLink = () => {
    const selectedPlan = document.querySelector('input[name="subscriptionPlan"]:checked');
    const selectedKey = selectedPlan?.value;
    const planSlug = Object.prototype.hasOwnProperty.call(PLAN_SLUGS, selectedKey)
      ? PLAN_SLUGS[selectedKey]
      : PLAN_SLUGS.monthly;
    const checkoutUrl = new URL("/account/subscription", PORTAL_ORIGIN);
    checkoutUrl.searchParams.set("plan", planSlug);
    checkoutUrl.searchParams.set("payment_method", "usdt-trc20");
    checkoutLink.href = checkoutUrl.toString();
  };

  document.querySelectorAll('input[name="subscriptionPlan"]').forEach((input) => {
    input.addEventListener("change", updateCheckoutLink);
  });

  checkoutLink.addEventListener("click", () => {
    if (redirectStatus) redirectStatus.textContent = "Opening the secure Institutional EA portal…";
  });

  updateCheckoutLink();
})();
