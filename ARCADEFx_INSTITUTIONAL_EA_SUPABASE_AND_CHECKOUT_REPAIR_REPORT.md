# Arcade FX and Institutional EA Supabase and Checkout Repair

**Status:** Landing-page checkout routing is repaired in this repository. The production Vercel, Supabase, and payment-provider configurations were not accessible for live verification. The Institutional EA Supabase build correction is present in the separate local application checkout and still needs its own review and deployment.

## Executive summary

The main site and account portal are separate applications. The main site is a static landing page in `gackstone/Institutional-EA-Landing-page`; the account and subscription experience is a Vite/React SPA in the Institutional EA monorepo. The landing page's pricing CTA used `https://arcadefx.live/account/subscription`, a route belonging to the portal SPA and not to the static marketing site. That host/path mismatch explains the reported 404.

Pricing now links to `https://portal.arcadefx.live/account/subscription` and carries only an allowlisted plan slug and the currently supported `usdt-trc20` method. The portal reads the monthly or annual slug, routes unauthenticated users through its own sign-in/sign-up flow with a relative `next` path, and returns them to that plan. It creates invoices only after authentication. No token or price is carried from the marketing domain.

The Supabase warning has a separate code cause in the portal source: the client read Vite variables through a dynamic `import.meta.env[key]` lookup. A local production build confirmed that this did not embed the configured values. The correction uses statically named Vite property access and was verified in a successful local production build. That correction is committed in the separate local Institutional EA checkout as `5a7f073` on `codex/payment-system-restore`; it has not been pushed or deployed to the Institutional EA repository.

## Repositories and deployment configuration

| Application | Repository | Source/deployment findings |
|---|---|---|
| Marketing and pricing | `https://github.com/gackstone/Institutional-EA-Landing-page.git` | Plain HTML/CSS/JS in `landing/`, no build step. The repo README instructs Vercel to use Root Directory `landing`, Framework `Other`, and no build command. `landing/vercel.json` enables clean URLs. |
| Account portal | `https://github.com/gackstone/Institutional-EA.git` | Vite/React SPA in `apps/web`. Its Vercel config uses `npm run build`, output `dist`, and rewrites routes to `index.html`, covering `/auth/sign-in`, `/pricing`, `/account/subscription`, and `/auth/callback`. The actual Vercel Root Directory and deployed source branch are dashboard settings, not defined by that file. |

The landing repository's latest `origin/main` was fetched before work. The repair is on `codex/portal-checkout-redirect`, based on that latest branch. Vercel project linkage, deployed branch, production/preview variable scopes, build logs, deployment timestamps, and custom-domain assignments could not be inspected here. The production pages were also inaccessible through the available web reader. No DNS, Vercel, Supabase, or production environment settings were changed.

The Institutional EA repository's deployment guide currently contains a stale statement directing customers to `arcadefx.live/account/subscription` and describing that domain as the app host. The intended confirmed portal hostname in this task is `portal.arcadefx.live`; the root repository guide and its Vercel project settings still need a separate update/verification.

## Supabase environment investigation

The portal client expects these public Vite variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (accepts the current public publishable-key format or a legacy anon key)
- `VITE_PUBLIC_SITE_URL` (used for confirmation and password-recovery callbacks)

The local project environment was paired with Supabase project `itnxilvehaeokxvauujk`; the public key is present in local ignored environment files and was not included in this repository or report. A previous local production build showed the project URL, portal URL, and public key were absent from the bundle with dynamic lookup. After static property access, the production bundle contained those configured values. The build was also scanned against existing local server credentials; service-role key, JWT secret, database URLs, and payment/provider credentials were not present in the web bundle.

The build correction validates the expected Supabase project host, HTTPS site URL (allowing localhost for development), missing variable names, and the public key format. It never prints values. A remote Supabase endpoint check could not be completed because outbound access failed. The key should still be confirmed in the named Supabase project's **Settings → API Keys** before deployment. The `.env.production` file in the Institutional EA workspace is ignored by Git and was not pushed.

### Vercel follow-up for the portal

In the Institutional EA Vercel project, inspect existing values before editing, then ensure the three public variables above are set for **Production**. Confirm Root Directory `apps/web`, build command `npm run build`, output directory `dist`, and access to shared source outside that directory (`packages/cloud-contract`). Redeploy after settings and code are in place. Do not add `SUPABASE_SERVICE_ROLE_KEY`, secret keys, database passwords, or payment secrets as `VITE_` variables.

Set Supabase Auth URL Configuration Site URL to `https://portal.arcadefx.live` and allow `https://portal.arcadefx.live/auth/callback` for email confirmation/recovery redirects. No auth token should be added to a cross-domain checkout URL.

## Checkout root cause and corrected flow

**Confirmed root cause:** `landing/pricing.html` linked to `https://arcadefx.live/account/subscription`. The current landing application is static, while `/account/subscription` is a route in the separate portal SPA. The marketing host therefore does not serve that route.

**Corrected flow:**

1. A customer selects monthly or annual on the pricing page.
2. `landing/js/pricing-checkout.js` maps the radio value through a fixed allowlist to `institutional-ea-pro-monthly` or `institutional-ea-pro-annual`.
3. The link is built against the fixed `https://portal.arcadefx.live` origin and `/account/subscription` route, with `plan` and fixed `payment_method=usdt-trc20` query values. Unknown selection values fall back to the monthly slug; arbitrary URLs cannot change the destination.
4. The portal page reads the supported plan slug. For a signed-out visitor it creates a relative `/auth/sign-in?next=...` or `/auth/sign-up?next=...` route. The portal's existing callback flow returns to that safe same-origin route after sign-in/registration. The session remains within the portal origin; no auth token is transferred from `www.arcadefx.live`.
5. Once authenticated, the portal calls its existing `create-payment-invoice` Supabase Edge Function. That function requires a valid user JWT, accepts only known plan slugs, and delegates invoice creation to the server-side `create_payment_invoice_v2` RPC. Price/duration come from server-side plan data, not from the landing page URL.
6. The customer receives the existing direct Binance USDT (TRC20) instructions and submits a transaction hash. The browser does not verify transfers or activate access. An authorized administrator performs the on-chain checklist and approves through the protected review function/RPC; subscription activation and audit recording occur server-side.

The historical `POST /api/v1/payments/crypto/invoice` endpoint is not referenced in either current repository's application source. Its reported 401 response cannot be reproduced from the available environment, so its current external service status is unverified. The supported current path is the authenticated Supabase function, not that legacy endpoint. The landing repository's former checkout and PayHero/chain-check functions are retired and return HTTP 410; the retired response URL was corrected to point to the portal as well.

There is no payment-provider callback that automatically verifies and activates a subscription in the current supported flow. Binance transfer verification is manual administrator review. PayHero/mobile money and cards remain marked unavailable/coming soon. This preserves current payment behavior and prevents a frontend redirect or success message from granting access.

## Files changed in this repository

- `landing/pricing.html` — corrected secure-checkout link, monthly fallback URL, accessible redirect status, and script reference.
- `landing/js/pricing-checkout.js` — fixed-origin portal redirect and monthly/annual allowlist.
- `landing/supabase/functions/_shared/retired-checkout.ts` — corrected the URL returned by retired endpoints.
- `landing/tests/billing-ui.test.mjs` — covers portal origin, supported plans, tampered selection fallback, and retired endpoint URL.
- `landing/BILLING-DEPLOYMENT.md` and `landing/README.md` — describe the portal destination and existing authenticated/manual-verification flow.
- `ARCADEFx_INSTITUTIONAL_EA_SUPABASE_AND_CHECKOUT_REPAIR_REPORT.md` — this investigation and deployment report.

No database schema, account records, payment history, production domains, or DNS settings were changed.

## Tests and verification

**Passed:** `node --test tests/*.test.mjs` in `landing/` (20 tests, 0 failures). This includes the new monthly/annual redirect behavior, fixed portal host, hostile selection fallback, and the 410 retired endpoint response.

**Passed in the separate Institutional EA checkout:** TypeScript and `npm run build` completed; the Vite output included the production Supabase URL, portal URL, and configured public key, and excluded the checked local private credentials. This is local build evidence only, not proof of a production deployment.

**Not live-tested:** Supabase sign-in/sign-up/password reset, a real authenticated invoice, actual USDT transfer submission, administrator review, subscription activation, Vercel domain routing, and desktop/mobile browser behavior. No production user/payment credentials or provider access were available. Do not treat these flows as production-verified based on the static landing test.

## Remaining actions and production verification

1. Review and merge/deploy the pushed landing-page feature branch to the configured production branch. Confirm that Vercel uses the landing repository, Root Directory `landing`, and the existing `www.arcadefx.live` domain assignment.
2. Separately review and push the Institutional EA Supabase build correction from commit `5a7f073` to the Institutional EA repository; that repository was not the push target in this task. Confirm the portal Vercel project is connected to the intended repository/branch and that `portal.arcadefx.live` is assigned to the portal app.
3. Set/verify the portal's three public Vite variables in Vercel Production and confirm them against the Supabase project dashboard. Redeploy the portal after the code and values are present.
4. Verify Supabase Auth Site URL and callback allowlist, then test sign-in, new-account confirmation, password recovery, and return-to-selected-plan using a controlled test account.
5. Test invoice creation for each plan with that account. Confirm the invoice price/duration match server-side plans, duplicate active invoices are prevented, a submitted TXID remains pending, and only administrator verification activates access.
6. Check direct production URLs: marketing `/pricing`, portal `/auth/sign-in`, portal `/account/subscription?plan=institutional-ea-pro-monthly&payment_method=usdt-trc20`, annual variant, and `/auth/callback`. Confirm the old marketing-host `/account/subscription` URL is no longer linked from pricing.

The landing code is ready for review on the pushed feature branch. The portal Supabase correction and both production deployments remain separate, unverified deployment actions.
