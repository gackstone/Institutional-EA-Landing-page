# TRC20 checkout deployment

The landing page uses the existing Institutional EA Supabase project, project ref `itnxilvehaeokxvauujk`. The billing tables stay in the separate `billing` schema. The new checkout migration is not applied, the functions are not deployed, and billing remains closed by default.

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
5. Configure the required secrets below. The existing Binance wallet setting is `DEPOSIT_ADDRESS`; do not copy its value into Git. Billing opens automatically only when all secrets, positive KES prices, and valid Tron addresses are present. No paywall flag is used. Never place credentials, API keys, or private values in Git.
6. Fill the public project URL and anon key in `js/billing-config.js` using the project’s public client settings. Do not add the service-role key there. The project ref and URL are already set; the anon key intentionally remains a placeholder in Git.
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

8. The callback URL to register with PayHero is `https://itnxilvehaeokxvauujk.supabase.co/functions/v1/payhero-callback`. The callback function has JWT verification disabled because PayHero does not send a Supabase token. Billing config keeps the page at “Payments opening soon” until every required setting is present and the configured USDT address validates.
9. Keep all development checks on test data. Do not send real funds or perform a real blockchain transaction as part of this checkout implementation.
10. Before sales, remove the Windows installer from public GitHub Releases and update the product repository’s release workflow so it is not uploaded publicly again. This branch changes only the landing-page repository.
11. Review payment verification, TXID uniqueness, private signed downloads, restore behavior, and legal copy before accepting payments. PayHero payment status activates a subscription only when its status response includes a successful result, exact order reference, and exact amount. If PayHero omits either field, the checkout stays unconfirmed.

## PayHero secrets and pricing

Run these from `landing/` after replacing every `replace-with-*` placeholder with the corresponding value in your own terminal. Do not paste real values into this file or Git. The PayHero values are the credentials supplied for this integration; the auth token value must include its `Basic ` prefix.

```powershell
supabase secrets set BILLING_SERVICE_ROLE_KEY=replace-with-service-role-key TRONGRID_API_KEY=replace-with-trongrid-api-key RECEIPT_HASH_SECRET=replace-with-long-random-secret DEPOSIT_ADDRESS=replace-with-confirmed-binance-tron-address USDT_TRC20_CONTRACT=TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t INSTALLER_BUCKET=installers PAYHERO_USERNAME=replace-with-payhero-username PAYHERO_PASSWORD=replace-with-payhero-password PAYHERO_CHANNEL_ID=replace-with-numeric-channel-id 'PAYHERO_BASIC_AUTH=Basic replace-with-payhero-basic-auth-token' PRICE_KES_MONTHLY=replace-with-monthly-price-in-kes PRICE_KES_ANNUAL=replace-with-annual-price-in-kes
```

Required plan prices are `PRICE_KES_MONTHLY` and `PRICE_KES_ANNUAL`; provide positive whole-number KES amounts. The backend determines the amount from these secrets, never from browser input. USDT plan prices remain 50 USDT monthly and 300 USDT annually. The PayHero integration currently offers M-Pesa only. Airtel and card remain unavailable unless PayHero documents and enables those methods for this account.

The new unapplied migration is `supabase/migrations/20261202000003_payhero_checkout.sql`. Review it and apply it after the existing billing migrations. Orders expire after 15 minutes. Callback data, provider reference, CheckoutRequestID, provider, and payment status are stored in `billing.payhero_orders`.

## Roll back

1. Remove a required payment secret (for example, `PAYHERO_BASIC_AUTH`) to close new orders; billing config will report closed and pricing will show “Payments opening soon.”
2. Restore the secret only after correcting the issue and confirming all settings.
3. Keep installers private. Restore public downloads only after updating both the release assets and product release workflow.

## Payment acceptance

The server accepts only successful, solidified TRON transactions that match an order’s exact unique USDT amount, configured recipient, official USDT TRC20 contract, and time window. Each transaction ID is unique in the database. Verification is rate-limited by IP and by order/IP; order expiry is 30 minutes. The client cannot mark an order paid or activate a subscription.
