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

Pricing is displayed in USD. Customers choose a monthly or annual package, then continue to the authenticated portal at `https://portal.arcadefx.live/account/subscription`. The selected plan slug is carried to the portal, where authentication continues back to that plan before a server-validated invoice is created. Customers can submit a TRON transaction hash for administrator verification; this static page does not create invoices, inspect the blockchain, or grant access. USDT on TRON (TRC20) is the available wallet payment method. Mobile money and card payments are marked Coming soon.

For the current deployment steps, see [the root deployment guide](https://github.com/gackstone/Institutional-EA/blob/main/docs/DIRECT_USDT_TRON_PAYMENT_DEPLOYMENT.md). Do not deploy the retired landing-page checkout functions or configure TronGrid/PayHero credentials.

Run the landing-page checks with:

```bash
node --test tests/*.test.mjs
```
