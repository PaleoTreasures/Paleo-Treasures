# Paleo Treasures website

Fossil Megalodon teeth store at paleotreasures.com. Plain static HTML, no build step.

## Layout
- `site/` is exactly what gets deployed. `index.html` (home, images inlined as base64, ~350 KB), `terms.html` (/terms), `privacy.html` (/privacy).
- Everything outside `site/` (README, scripts, config) is never served.

## Deploying
Hosting is Cloudflare Pages project `paleo-treasures`, direct upload (NOT connected to GitHub; pushing alone does not deploy).
1. Commit changes.
2. `./deploy.sh` publishes a preview at preview.paleo-treasures.pages.dev. Show the user that URL.
3. Only after the user approves: `./deploy.sh production` pushes to GitHub and makes it live on paleotreasures.com.

The script refuses to run with uncommitted changes, so GitHub always matches what is live.

## Credentials
- Cloudflare token: macOS Keychain service `cloudflare-api-token`, loaded as `CLOUDFLARE_API_TOKEN` by ~/.zprofile. Run commands via `zsh -lc` if the env var is missing.
- GitHub: `gh` CLI, account PaleoTreasures.
- Never write tokens or Stripe secret keys into this repo. Stripe secret goes in Cloudflare Pages secrets (`wrangler pages secret put`).

## Domains
paleotreasures.net and .org (plus www) 301-redirect to paleotreasures.com via Cloudflare rules. Don't change their DNS.

## Design
Use the `ui-ux-pro-max` skill for front-end design work. Keep the existing brand: "Where Primitive Meets Prestige."

## Products and checkout (standing rule)
- Everything for sale lives in `site/products.json`. It is the ONLY place to add, edit, price, hide or remove a listing. Never hard-code a product, price or buy link in `index.html`.
- Any item added to `products.json` automatically gets an "Add to cart" button, goes in the cart, and checks out through Stripe. No per-item Stripe setup, Payment Link or button embedding is needed.
- Fields: `id` (unique, never reuse), `section` (`megalodon` or `apparel`), `name`, `desc`, `price` in cents, optional `meta`, `tier`, `tint`, `image`, `sizes` (apparel), `unique: true` for one-of-a-kind pieces (qty 1, marked Sold automatically after payment), `hidden: true` to take it off the site.
- Checkout runs in Cloudflare Pages Functions (`functions/api/checkout.js`, `functions/api/sold.js`, helpers in `lib/store.js`). Prices and shipping are always read server-side from `products.json`.
- Shipping: free over `shipping.free_over` (cents); otherwise `shipping.flat_rate`. US only.
- Stripe secret key is the Cloudflare Pages secret `STRIPE_SECRET_KEY`. Never put it in the repo.
- Because of Functions, deploys must use `./deploy.sh` (wrangler). Dashboard drag-and-drop uploads do NOT include Functions and would break checkout.
