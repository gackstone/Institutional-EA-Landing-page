(() => {
  const checkoutLink = document.getElementById("secure-checkout-link");
  if (!checkoutLink) return;

  const redirectStatus = document.getElementById("checkout-redirect-status");
  checkoutLink.href = window.IEARegistration.url;

  checkoutLink.addEventListener("click", () => {
    if (redirectStatus) redirectStatus.textContent = "Opening the registration portal…";
  });
})();
