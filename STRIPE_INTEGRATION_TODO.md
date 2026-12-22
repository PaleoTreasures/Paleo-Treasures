# Stripe integration: remaining steps

This is the single source of truth for finishing the Stripe embedded payment form (Checkout Session with `ui_mode: "form"`). This file lives outside `site/`, so it is never served.

## Values to Replace

None. The existing Checkout Session call already uses real values for every `sample_only` parameter:

**Files checked:**
- [functions/api/checkout.js](functions/api/checkout.js)

| Field | Current Value | Notes |
|-------|--------------|-------|
| mode | `payment` | One-time purchases. Correct for this store. |
| return_url | `${origin}/thanks?session_id={CHECKOUT_SESSION_ID}` | Reuses the old `success_url`. [site/thanks.html](site/thanks.html) exists and clears the cart. |
| line_items | Built from [site/products.json](site/products.json) with `price_data` | Prices are read server-side from `products.json`. No Stripe Price IDs are needed (see CLAUDE.md, "Products and checkout"). |

## Configured Parameters

These parameters come from Checkout Studio and are set exactly as configured.

**Files containing these parameters:**
- [functions/api/checkout.js](functions/api/checkout.js)

| Parameter | Value |
|-----------|-------|
| ui_mode | `form` |
| integration_identifier | `custom_embedded_web_0002` |
| billing_address_collection | `auto` |
| phone_number_collection | `{ enabled: false }` |
| automatic_tax | `{ enabled: false }` |
| submit_type | `auto` |
| payment_method_collection | Not set. It only applies to `mode: "subscription"`, and this store uses `payment`. |

The client uses the configured appearance (`theme: "stripe"`, `colorPrimary: #0570de` and so on) in [site/index.html](site/index.html).

## Decisions to confirm

1. **Shipping address collection was kept.** Checkout Studio did not include `shipping_address_collection`, and the integration rules say to remove Studio settings that are unset. It was kept because this store ships physical items and needs an address to fulfil orders. `shipping_options` (flat rate or free over $100, US only) was kept for the same reason. To follow Studio exactly, turn shipping address collection on in Checkout Studio, or tell Claude to remove both parameters.
2. **`custom_text` was kept** ("All sales final. By paying you agree to our Terms…"). It is the store's own setting. Check during testing that it still shows in the embedded form.

## Setup

1. **Secret key (server only).** Set `STRIPE_SECRET_KEY` as a Cloudflare Pages secret in both environments. Run each command yourself and paste the `sk_test_…` key when wrangler asks. Never put the key in the repo or in chat.
   ```
   zsh -lc 'wrangler pages secret put STRIPE_SECRET_KEY --project-name paleo-treasures --env preview'
   zsh -lc 'wrangler pages secret put STRIPE_SECRET_KEY --project-name paleo-treasures'
   ```
2. **Publishable key (public).** Set `STRIPE_PUBLISHABLE_KEY` (`pk_test_…`) the same way, in both environments. It is not secret. The checkout endpoint returns it to the browser alongside the session's `client_secret`, so it is never hard-coded in `index.html`.
3. **Deploy with `./deploy.sh` only.** Checkout runs in Pages Functions, and dashboard uploads do not include Functions.

No `.env` file is used. Cloudflare Pages secrets play that role.

## What changed

- [functions/api/checkout.js](functions/api/checkout.js): added the Studio parameters above, replaced `success_url` with `return_url`, and removed `cancel_url` (embedded forms have no cancel page; "Back to cart" replaces it). The endpoint now returns `{ client_secret, publishable_key }` instead of a redirect `url`.
- [lib/store.js](lib/store.js): `Stripe-Version` changed from `2024-06-20` to `2026-03-25.dahlia`, which `ui_mode: "form"` requires. It also applies to the sold-items lookup (`payment_intents/search`).
- [site/index.html](site/index.html): loads `https://js.stripe.com/dahlia/stripe.js` in `<head>` (never self-hosted). Pressing Checkout in the cart drawer now shows the Stripe payment form inside the drawer (`#checkout-form`), with a "Back to cart" button.

No new files besides this one, and no new routes.

## How it works

1. The shopper presses **Checkout** in the cart drawer.
2. The browser POSTs the cart to `/api/checkout`. The function re-prices everything from `products.json`, checks one-of-a-kind pieces haven't sold, and creates a Checkout Session.
3. The function returns the session's `client_secret` and the publishable key.
4. The page calls `stripe.initCheckoutFormSdk(...)`, mounts the form in the drawer, and confirms payment when the shopper submits.
5. Stripe sends the shopper to `/thanks?session_id=…`, which clears the cart. Sold unique pieces are picked up by `/api/sold` from Stripe.

## Testing

Use the preview site (`./deploy.sh`, then https://preview.paleo-treasures.pages.dev) with test keys:

| Card | Result |
|------|--------|
| 4242 4242 4242 4242 | Succeeds |
| 4000 0025 0000 3155 | Requires 3D Secure authentication |
| 4000 0000 0000 9995 | Declined (insufficient funds) |

Any future expiry date, any CVC, any ZIP. Check that the shipping address is collected, shipping is charged correctly (free over $100), and a one-of-a-kind piece shows Sold afterwards. Payments appear in the Stripe Dashboard in test mode.

## Next steps

- Products and prices: edit [site/products.json](site/products.json) only.
- Going live: replace both keys with `sk_live_…` / `pk_live_…` in Cloudflare (same commands), then deploy.
- Fulfilment: orders, addresses and receipts are in the Stripe Dashboard under Payments. A `checkout.session.completed` webhook could add email alerts or order tracking later; none exists yet.

## Resources

- https://support.stripe.com
- https://docs.stripe.com/mcp
