# Billing Deployment Notice

The standalone landing-page checkout has been retired. Its former checkout, PayHero, and blockchain-verification endpoints now return HTTP 410 and direct customers to the authenticated account portal. Do not deploy the old `billing` schema flow or configure TronGrid/Binance API keys or PayHero credentials.

Public pricing links to the authenticated Institutional EA portal at `https://portal.arcadefx.live/account/subscription`. The selected monthly or annual plan is carried in a fixed allowlisted `plan` parameter; the portal accepts only its known plan slugs, creates an invoice after authentication, accepts transaction submissions, and requires administrator verification before access is activated.

The portal's sign-in and sign-up routes preserve the relative subscription destination in their `next` parameter and return the customer to the selected plan after authentication. No authentication token is passed between domains. The browser does not set invoice prices or activate subscriptions.

For the current migration, Edge Function deployment, private installer storage, and operational checks, see the Institutional EA root repository's `docs/DIRECT_USDT_TRON_PAYMENT_DEPLOYMENT.md`. Do not copy credentials into this repository or the browser.
