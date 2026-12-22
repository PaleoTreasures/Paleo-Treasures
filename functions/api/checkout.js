import { loadCatalog, json, stripe, soldIds } from '../../lib/store.js';

// POST /api/checkout  body: {"items":[{"id":"tee-logo","size":"L","qty":2}, ...]}
// Prices, names and shipping come from products.json on the server, never from the browser.
export async function onRequestPost({ request, env }) {
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Checkout is not switched on yet. Please email support@paleotreasures.com to order.' }, 503);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const raw = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];
  if (!raw.length) return json({ error: 'Your cart is empty.' }, 400);

  const { cat, byId } = await loadCatalog(request, env);
  const lines = [];
  const uniques = new Set();
  for (const it of raw) {
    const p = byId.get(String(it?.id));
    if (!p) return json({ error: 'An item in your cart is no longer available.', remove: it?.id }, 409);
    let size;
    if (p.sizes?.length) {
      size = String(it.size || '');
      if (!p.sizes.includes(size)) return json({ error: `Please choose a size for ${p.name}.` }, 400);
    }
    let qty = Math.floor(Number(it.qty) || 1);
    if (p.unique) {
      if (uniques.has(p.id)) continue;
      uniques.add(p.id);
      qty = 1;
    }
    qty = Math.min(Math.max(qty, 1), 10);
    lines.push({ p, size, qty });
  }

  if (uniques.size) {
    const sold = await soldIds(env);
    const gone = [...uniques].filter(id => sold.has(id));
    if (gone.length) return json({ error: 'Sorry, a one-of-a-kind piece in your cart has just sold.', sold: gone }, 409);
  }

  const subtotal = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
  const ship = cat.shipping || {};
  const free = subtotal > (ship.free_over ?? 10000);
  const origin = new URL(request.url).origin;
  const ids = [...uniques].join(',');

  // Default: Stripe's payment form embedded in the cart. Fallback (body.hosted):
  // Stripe's own hosted checkout page, used when the embedded form can't load.
  const hosted = body.hosted === true;
  const thanks = `${origin}/thanks?session_id={CHECKOUT_SESSION_ID}`;
  const params = {
    ...(hosted
      ? { success_url: thanks, cancel_url: `${origin}/?cart=open`,
          custom_text: { submit: { message: 'All sales final. By paying you agree to our Terms at paleotreasures.com/terms.' } } }
      : { ui_mode: 'form', integration_identifier: 'custom_embedded_web_0002', return_url: thanks }),
    mode: 'payment',
    billing_address_collection: 'auto',
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    submit_type: 'auto',
    shipping_address_collection: { allowed_countries: { 0: 'US' } },
    shipping_options: {
      0: {
        shipping_rate_data: {
          type: 'fixed_amount',
          display_name: free ? 'Free shipping (orders over $100)' : (ship.flat_label || 'Shipping'),
          fixed_amount: { amount: free ? 0 : (ship.flat_rate ?? 0), currency: cat.currency || 'usd' },
          delivery_estimate: { minimum: { unit: 'business_day', value: 3 }, maximum: { unit: 'business_day', value: 10 } },
        },
      },
    },
    metadata: { pt_unique: uniques.size ? '1' : '0', pt_items: ids },
    payment_intent_data: { metadata: { pt_unique: uniques.size ? '1' : '0', pt_items: ids } },
    line_items: Object.fromEntries(lines.map((l, i) => [i, {
      quantity: l.qty,
      price_data: {
        currency: cat.currency || 'usd',
        unit_amount: l.p.price,
        product_data: {
          name: l.size ? `${l.p.name} (${l.size})` : l.p.name,
          description: l.p.desc || undefined,
          metadata: { pt_id: l.p.id, size: l.size || '' },
        },
      },
    }])),
  };

  try {
    const s = await stripe(env, 'POST', 'checkout/sessions', params);
    if (hosted) return json({ url: s.url });
    return json({ client_secret: s.client_secret, publishable_key: env.STRIPE_PUBLISHABLE_KEY || '' });
  } catch (e) {
    return json({ error: 'Checkout could not start. Please try again or email support@paleotreasures.com.' }, 502);
  }
}
