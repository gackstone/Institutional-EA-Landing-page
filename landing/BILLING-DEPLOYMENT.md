# TRC20 checkout deployment

The landing page uses the existing Institutional EA Supabase project, project ref `itnxilvehaeokxvauujk`. The billing tables stay in the separate `billing` schema. The new checkout migration is not applied, the functions are not deployed, and billing remains closed by default.

The `billing-config` Edge Function derives its public readiness response from provider-specific Edge Function environment variables; there is no `billing_config` table or required configuration row. A missing Binance setting is returned as a non-secret diagnostic code and does not prevent the pricing page from rendering.

Browser calls are allow-listed for `https://arcadefx.live` and `https://www.arcadefx.live`; the Edge Functions return preflight responses for those origins and no wildcard origin. Both hostnames must remain on the deployed allow-list if the site is served from both.

## Supabase configuration

1. From the `landing/` directory, link the CLI to the existing project:

   ```powershell
   $env:SUPABASE_PROJECT_REF = "itnxilvehaeokxvauujk"
   supabase link --project-ref $env:SUPABASE_PROJECT_REF
   ```

   `supabase/config.toml` also records the existing project under `[remotes.production]`.

2. Review the SQL changes before applying either migration. First run a dry-run and inspect the output. Do not apply migrations until you approve them:

   ```powershell
   supabase db push --remote --dry-run
   supabase db push --remote
   ```

   The TRC20 checkout migration is `supabase/migrations/20261202000002_trc20_checkout.sql`. It shortens open order validity to 30 minutes and ensures transaction IDs remain unique.

3. In Supabase **Project Settings → API → Exposed schemas**, expose `billing`. Keep its row level security and grants as defined in the migrations. Do not add anonymous or authenticated policies.
4. Create a private Storage bucket named `installers` and upload the approved Windows installer as `InstitutionalEA-Setup.exe`. Do not enable public access.
5. Configure the server secrets below. Binance readiness is independent of PayHero and card payments: `BINANCE_USDT_ENABLED=true` plus the Supabase service credentials, TronGrid key, receipt secret, the wallet shown in `.env.example`, and the official TRC20 USDT contract enable only the USDT route. The backend rejects a wallet or contract that differs from those approved values. `PAYHERO_ENABLED` defaults to false and is required before the separate M-Pesa endpoint can be used. KES prices are only needed for PayHero. Never place private credentials in Git.
6. `js/billing-config.js` contains the project's publishable client key. That key is designed for browser use; never put the service-role key there.
7. After the migration and secrets are in place, deploy the Edge Functions:

   ```powershell
   supabase functions deploy billing-config --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy create-order --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy check-payment --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy restore --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy get-download --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy subscription-status --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy create-mobile-order --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy payhero-status --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy payhero-callback --project-ref $env:SUPABASE_PROJECT_REF
   ```

8. Register the configured `PAYHERO_CALLBACK_URL` with PayHero only when preparing a separate Mobile Money launch. The callback function has JWT verification disabled because PayHero does not send a Supabase token. Missing PayHero settings leave Mobile Money marked Coming Soon and do not affect the Binance USDT route.
9. Keep all development checks on test data. Do not send real funds or perform a real blockchain transaction as part of this checkout implementation.
10. The product repository release workflow now uploads the Windows installer to the private `installers` Supabase bucket and omits it from public GitHub Release assets. Before the next product release, configure GitHub repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; the release will fail rather than publish a public installer if either secret is missing. Keep the bucket private.
11. Review payment verification, TXID uniqueness, private signed downloads, restore behavior, and legal copy before accepting payments. PayHero payment status activates a subscription only when its status response includes a successful result, exact order reference, and exact amount. If PayHero omits either field, the checkout stays unconfirmed.

## Binance server settings

After reviewing and applying the TRC20 migration, configure the server-side settings. The received wallet address is public, but service keys and the receipt hash secret must stay in Supabase secrets:

```powershell
supabase secrets set BINANCE_USDT_ENABLED=true BILLING_SERVICE_ROLE_KEY=replace-with-service-role-key TRONGRID_API_KEY=replace-with-trongrid-api-key RECEIPT_HASH_SECRET=replace-with-long-random-secret DEPOSIT_ADDRESS=TPP26iUrsJmstHVGh38rHYBipo6drZvj9D USDT_TRC20_CONTRACT=TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t INSTALLER_BUCKET=installers
```

## Optional PayHero settings and pricing

Run these from `landing/` after replacing every `replace-with-*` placeholder with the corresponding value in your own terminal. Do not paste real values into this file or Git. The PayHero values are the credentials supplied for this integration; the auth token value must include its `Basic ` prefix.

```powershell
supabase secrets set PAYHERO_ENABLED=false PAYHERO_USERNAME=replace-with-payhero-username PAYHERO_PASSWORD=replace-with-payhero-password PAYHERO_CHANNEL_ID=replace-with-numeric-channel-id 'PAYHERO_BASIC_AUTH=Basic replace-with-payhero-basic-auth-token' PAYHERO_CALLBACK_URL=https://itnxilvehaeokxvauujk.supabase.co/functions/v1/payhero-callback PAYHERO_API_BASE_URL=https://backend.payhero.co.ke PRICE_KES_MONTHLY=replace-with-monthly-price-in-kes PRICE_KES_ANNUAL=replace-with-annual-price-in-kes
```

Required plan prices are `PRICE_KES_MONTHLY` and `PRICE_KES_ANNUAL`; provide positive whole-number KES amounts. The backend determines the amount from these secrets, never from browser input. USDT plan prices remain 50 USDT monthly and 300 USDT annually. The PayHero integration currently offers M-Pesa only. Airtel and card remain unavailable unless PayHero documents and enables those methods for this account.

The new unapplied migration is `supabase/migrations/20261202000003_payhero_checkout.sql`. Review it and apply it after the existing billing migrations. Orders expire after 15 minutes. Callback data, provider reference, CheckoutRequestID, provider, and payment status are stored in `billing.payhero_orders`.

## Roll back

1. Set `BINANCE_USDT_ENABLED=false` to stop new Binance USDT orders; existing receipt restoration and eligible downloads use their separate backend readiness check.
2. Keep `PAYHERO_ENABLED=false` until the provider setup is independently verified. Neither PayHero nor card settings are required for USDT checkout.
3. Keep installers private. Restore public downloads only after updating both the release assets and product release workflow.

## Payment acceptance

The server accepts only successful, solidified TRON transactions that match an order’s exact unique USDT amount, configured recipient, official USDT TRC20 contract, and time window. Each transaction ID is unique in the database. Verification is rate-limited by IP and by order/IP; order expiry is 30 minutes. The client cannot mark an order paid or activate a subscription.
