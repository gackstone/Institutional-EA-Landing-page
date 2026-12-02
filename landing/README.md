# Institutional EA — Landing Page

Standalone static marketing and download landing page for **Institutional EA**. Built with plain HTML, CSS, and vanilla JavaScript (no framework, no build step, no `npm install`).

## Structure

```text
landing/
├── index.html
├── css/
│   └── style.css
├── js/
│   └── main.js
├── assets/
│   ├── apple-touch-icon.png
│   ├── favicon-32.png
│   ├── favicon-192.png
│   ├── favicon.svg
│   ├── logo-source.png
│   ├── logo.png
│   ├── logo.svg
│   ├── mockup-desktop.svg
│   ├── mockup-desktop-alt.svg
│   ├── mockup-phone-main.svg
│   ├── mockup-phone-alt.svg
│   └── og-image.png
└── README.md
```

## Updating Download Links (including iOS)

All external and download URLs are centralized in the `LINKS` object at the top of `landing/js/main.js`.

When an iOS release becomes available, paste the URL into `LINKS.ios` in `landing/js/main.js`:

```js
const LINKS = {
  // ...
  ios: "https://github.com/gackstone/Institutional-EA/releases/latest/download/...",
};
```

Every iOS button across the navigation menu and hero section will automatically enable and wire up with `target="_blank" rel="noopener noreferrer"`.

## Local Preview

Run any static file server from the `landing/` directory:

### Option 1: Python

```bash
cd landing
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

### Option 2: Node.js (`npx serve`)

```bash
npx serve landing
```

## Static Deployment

Because there is no build step, set the project root/publish directory to `landing`:

- **Vercel**: Import the repository, set **Root Directory** to `landing`, **Framework Preset** to `Other`, and leave Build Command empty.
- **GitHub Pages**: Deploy the `landing/` folder via a GitHub Actions workflow using `actions/upload-pages-artifact` with `path: landing`, or publish the `landing/` contents to your Pages branch.
- **Netlify / Cloudflare Pages**: Set **Publish directory** (or **Build output directory**) to `landing` with no build command.

## Subscription Billing

Billing uses the existing Institutional EA Supabase project (`itnxilvehaeokxvauujk`) and a separate `billing` schema. The Supabase CLI remote is recorded in `supabase/config.toml`; the wallet address is read from `DEPOSIT_ADDRESS`. Pricing renders regardless of provider configuration. Binance USDT readiness depends only on its own feature flag and blockchain/backend settings; PayHero is opt-in and card payments remain unavailable. The billing migrations are unapplied and Edge Functions are not deployed in the current Supabase project.

The checkout displays the existing USDT TRC20 deposit QR image from the product repository. It is cropped from the supplied wallet reference without redrawing or stretching the QR. The page makes no QR service or CDN request.

### Local checkout preview

From this `landing/` directory, create the ignored local mock override and start the static server:

```powershell
Copy-Item js/billing-local-override.example.js js/billing-local-override.js
npx serve .
```

Open `http://localhost:3000/pricing?plan=monthly`. The localhost-only M-Pesa mock intercepts billing requests and prints a warning in the browser console. It cannot contact PayHero or show USDT transfer details. Without the local mock, the pricing view still renders and the order button reports that the server checkout is not configured. Remove the override afterward with `Remove-Item js/billing-local-override.js`.

The override is ignored by Git and the loader refuses to activate it outside localhost. The committed config cannot enable the test flow.

Review [BILLING-DEPLOYMENT.md](BILLING-DEPLOYMENT.md) before preparing hosted billing. It lists Binance server settings, optional PayHero settings, required migrations, function deployments, and production checks.

Run the page and billing unit checks with:

```bash
node --test tests/*.test.mjs
```
