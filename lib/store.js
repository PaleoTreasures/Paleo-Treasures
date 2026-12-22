// Shared helpers for the checkout API (Cloudflare Pages Functions).
// The catalog is site/products.json, the same file the storefront renders from,
// so prices can never be changed from the browser.

export async function loadCatalog(request, env) {
  const url = new URL('/products.json', request.url);
  const res = await env.ASSETS.fetch(new Request(url));
  if (!res.ok) throw new Error('catalog unavailable');
  const cat = await res.json();
  const byId = new Map(cat.products.filter(p => !p.hidden).map(p => [p.id, p]));
  return { cat, byId };
}

export function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });
}

// Stripe expects application/x-www-form-urlencoded with bracketed keys.
function flatten(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') flatten(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(env, method, path, params) {
  const init = {
    method,
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'Stripe-Version': '2026-03-25.dahlia',
    },
  };
  let url = `https://api.stripe.com/v1/${path}`;
  if (params) {
    const body = flatten(params, '', new URLSearchParams());
    if (method === 'GET') url += `?${body}`;
    else {
      init.body = body;
      init.headers['content-type'] = 'application/x-www-form-urlencoded';
    }
  }
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Stripe error ${res.status}`);
  return data;
}

// One-of-a-kind items already paid for. Stripe is the record: every successful
// payment that contained a unique item is tagged pt_unique=1 with pt_items=id,id,...
export async function soldIds(env) {
  const sold = new Set();
  let page;
  for (let i = 0; i < 10; i++) {
    const r = await stripe(env, 'GET', 'payment_intents/search', {
      query: "status:'succeeded' AND metadata['pt_unique']:'1'",
      limit: 100,
      page,
    });
    for (const pi of r.data) {
      if (pi.amount_received > 0 && pi.metadata?.pt_items) {
        for (const id of pi.metadata.pt_items.split(',')) if (id) sold.add(id);
      }
    }
    if (!r.has_more) break;
    page = r.next_page;
  }
  return sold;
}
