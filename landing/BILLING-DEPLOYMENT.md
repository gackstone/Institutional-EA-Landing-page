# Billing Deployment Notice

The standalone landing-page checkout has been retired. Its former checkout, PayHero, and blockchain-verification endpoints now return HTTP 410 and direct customers to the authenticated account portal. Do not deploy the old `billing` schema flow or configure TronGrid/Binance API keys or PayHero credentials.

Public pricing now links to `https://arcadefx.live/account/subscription`. The portal creates invoices, accepts transaction submissions, and requires administrator verification before access is activated.

For the current migration, Edge Function deployment, private installer storage, and operational checks, see the Institutional EA root repository's `docs/DIRECT_USDT_TRON_PAYMENT_DEPLOYMENT.md`. Do not copy credentials into this repository or the browser.