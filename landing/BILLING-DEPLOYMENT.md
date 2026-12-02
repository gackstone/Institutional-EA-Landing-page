# Subscription payments deployment

The site remains static. Billing uses Supabase Edge Functions and a dedicated `billing` schema. Create a **separate Supabase project** for billing so customer receipts, payment events, and private installer access have their own keys, database, and operational boundary, separate from Companion data.

The authoritative paywall switch is the Supabase secret `PAYWALL_ENABLED`. It is absent/off by default. The public landing page reads it from the `billing-config` function. The browser never decides whether a payment or subscription is valid.

## Prepare the project

1. Create the dedicated Supabase project and configure its database password. Set the project reference and database connection string in your own PowerShell environment; do not place credentials in this repository:

   ```powershell
   $env:SUPABASE_PROJECT_REF = "your-project-ref"
   ```

2. From the `landing` directory, link the CLI and apply the reviewed migration **only after you approve it**:

   ```powershell
   supabase link --project-ref $env:SUPABASE_PROJECT_REF
   supabase db push --remote --dry-run
   supabase db push --remote
   ```

   Migration file: `supabase/migrations/20261202000001_billing.sql`. This migration has not been applied.

3. In Supabase **Project Settings → API → Exposed schemas**, add `billing`. Keep the schema grants and RLS settings from the migration. Do not create anon or authenticated policies.
4. Create a Storage bucket named `installers`, set it to **private**, and upload the approved installer at the bucket root as `InstitutionalEA-Setup.exe`. Do not enable public access.
5. Set `BILLING_SERVICE_ROLE_KEY`, `TRONGRID_API_KEY`, `RECEIPT_HASH_SECRET`, `DEPOSIT_ADDRESS`, `USDT_TRC20_CONTRACT`, and `PAYWALL_ENABLED=false` in the Supabase secret store. `SUPABASE_URL` is injected by Supabase. Generate a unique high-entropy receipt hash secret. The Edge Functions never log request or provider payloads.
6. Set the public Supabase project URL, anon key, and Edge Function base URL in `js/billing-config.js`. The anon key is public; do not put the service-role key there.
7. From `landing`, deploy the six public functions. Gateway JWT checks are disabled; the handlers enforce the live-site origin, validate inputs, and apply server-side rate limits. These endpoints intentionally do not require a user account:

   ```powershell
   supabase functions deploy billing-config --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy create-order --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy check-payment --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy restore --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy get-download --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy subscription-status --project-ref $env:SUPABASE_PROJECT_REF
   ```

8. Visit `https://arcadefx.live/payment-qr-test.html` after the static files and `billing-config` function are deployed. Scan with the Binance app and compare every character of its TRC20 deposit address with the displayed configured address. Do not enable payments until they match.
9. Use TRON Nile or Shasta for development checks. Never send real funds in development.
10. Remove `InstitutionalEA-Setup.exe` from every public GitHub Release. In the product repository's release workflow, remove the `.exe` from release asset upload steps so future releases cannot publish it again. This landing-page task does not modify the product repository or its workflow.
11. Before opening sales, briefly enable the flow for a controlled production smoke test. From a wallet the operator controls, complete one full monthly order (50 USDT plus its order suffix, with the withdrawal fee added so the received amount is exact). Confirm solidification, exact amount, unique TXID, subscription expiry, and a signed download that expires after five minutes. Then set `PAYWALL_ENABLED=false` again. The live order flow is reachable during this test window.
12. Confirm the installer exists only in the private bucket, the signed URL is not in the HTML/JavaScript or Git history added by this change, payment confirmation and restore work, and the public direct-download asset is gone. Then flip the switch with this one setting change:

   ```powershell
   supabase secrets set --project-ref $env:SUPABASE_PROJECT_REF PAYWALL_ENABLED=true
   ```

## Roll back

1. Close new billing immediately by setting `PAYWALL_ENABLED=false` in Supabase:

   ```powershell
   supabase secrets set --project-ref $env:SUPABASE_PROJECT_REF PAYWALL_ENABLED=false
   ```

2. Pricing disappears from navigation and direct visits show “Payments opening soon.” Paid active subscriptions continue to be verified server-side while the backend remains deployed.
3. If Windows downloads must revert to public direct downloads, restore the approved installer asset to a public release and restore the product release workflow's upload step before relying on the disabled-paywall download path. Keep the private bucket copy until the rollback is complete.

## Confirmation rule

A payment is accepted only after the TRON Solidity API returns a transaction receipt from the solidified chain and `receipt.result` is `SUCCESS`. The corresponding TronGrid TRC20 `Transfer` event must use the configured USDT contract, name the configured recipient, have the exact order amount, and have a block timestamp at or after order creation but before expiry. The database's unique `payments.txid` key prevents reuse. TronGrid account history is used to discover transfers; the Solidity API is used for final confirmation.

## Features used in both plans

These plan inclusions come from existing site copy: Windows desktop companion app, interactive charts with bot drawings, Start / Pause / Stop controls, and mobile monitoring of bot activity and charts. No update or support entitlement has been added as a paid feature. The legal note is explicitly marked for review.
