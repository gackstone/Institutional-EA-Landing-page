// Copy to billing-local-override.js for a localhost-only mock preview.
// This fake value is deliberately not a valid deposit wallet.
window.IEABillingLocalOverride = Object.freeze({
  enabled: true,
  address: "TEST ONLY - NOT A WALLET",
  usdtContract: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t",
});
