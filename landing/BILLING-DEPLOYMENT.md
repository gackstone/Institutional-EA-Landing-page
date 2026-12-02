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
5. In Supabase secrets, configure `BILLING_SERVICE_ROLE_KEY`, `TRONGRID_API_KEY`, `RECEIPT_HASH_SECRET`, `DEPOSIT_ADDRESS`, `USDT_TRC20_CONTRACT`, `INSTALLER_BUCKET`, and `PAYWALL_ENABLED=false`. The confirmed Binance wallet setting is `DEPOSIT_ADDRESS`. Never place its value, service-role key, TronGrid key, or receipt secret in Git. The official USDT TRC20 contract is `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`, listed on [Tether’s supported protocols page](https://tether.to/en/supported-protocols/).
6. Fill the public project URL and anon key in `js/billing-config.js` using the project’s public client settings. Do not add the service-role key there. The project ref and URL are already set; the anon key intentionally remains a placeholder in Git.
7. Deploy these six Edge Functions only when you are ready to configure the backend. `PAYWALL_ENABLED` must remain false:

   ```powershell
   supabase functions deploy billing-config --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy create-order --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy check-payment --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy restore --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy get-download --project-ref $env:SUPABASE_PROJECT_REF
   supabase functions deploy subscription-status --project-ref $env:SUPABASE_PROJECT_REF
   ```

8. Compare the backend-returned `DEPOSIT_ADDRESS` with Binance’s TRC20 deposit screen before opening checkout. The web page and QR use only the address returned by `billing-config`; the QR encodes only that plain address. Local preview uses a fake address and is not suitable for sending funds.
9. Keep all development checks on test data. Do not send real funds or perform a real blockchain transaction as part of this checkout implementation.
10. Before sales, remove the Windows installer from public GitHub Releases and update the product repository’s release workflow so it is not uploaded publicly again. This branch changes only the landing-page repository.
11. Review payment verification, TXID uniqueness, private signed downloads, restore behavior, and legal copy. Keep `PAYWALL_ENABLED=false` until those checks and your own operational review are complete. Enable it later only by deliberately changing that one Supabase secret to `true`.

## Roll back

1. Set `PAYWALL_ENABLED=false` in Supabase to close new checkout orders.
2. Pricing then shows “Payments opening soon.” Existing subscription verification and private downloads remain available while the Edge Functions stay deployed.
3. Keep installers private. Restore public downloads only after updating both the release assets and product release workflow.

## Payment acceptance

The server accepts only successful, solidified TRON transactions that match an order’s exact unique USDT amount, configured recipient, official USDT TRC20 contract, and time window. Each transaction ID is unique in the database. Verification is rate-limited by IP and by order/IP; order expiry is 30 minutes. The client cannot mark an order paid or activate a subscription.
