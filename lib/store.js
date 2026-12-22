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

// Calls the Stripe API. Network errors, timeouts, 409 lock conflicts, 429 and 5xx
// responses are retried up to 3 times with backoff. POSTs carry one Idempotency-Key
// across retries, so a retry can never create a second session or charge.
export async function stripe(env, method, path, params) {
  const headers = {
    Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
    'Stripe-Version': '2026-03-25.dahlia',
  };
  let url = `https://api.stripe.com/v1/${path}`;
  let body;
  if (params) {
    const enc = flatten(params, '', new URLSearchParams());
    if (method === 'GET') url += `?${enc}`;
    else {
      body = enc.toString();
      headers['content-type'] = 'application/x-www-form-urlencoded';
    }
  }
  if (method !== 'GET') headers['Idempotency-Key'] = crypto.randomUUID();
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 300 * 2 ** attempt));
    let res;
    try {
      res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(10000) });
    } catch (e) {
      lastErr = e; // network failure or timeout: retry
      continue;
    }
    let data = {};
    try { data = await res.json(); } catch {}
    if (res.ok) return data;
    const msg = data?.error?.message || `Stripe error ${res.status}`;
    if (res.status === 429 || res.status === 409 || res.status >= 500) { lastErr = new Error(msg); continue; }
    throw new Error(msg); // 4xx: a real problem with the request, retrying won't help
  }
  throw lastErr || new Error('Stripe unavailable');
}

// One-of-a-kind items already bought. Stripe is the record: every payment that
// contained a unique item is tagged pt_unique=1 with pt_items=id,id,...
// Bank (ACH) payments sit in "processing" for a few days; those count as sold too,
// so the same piece can't be bought twice while a bank payment clears.
export async function soldIds(env) {
  const sold = new Set();
  let page;
  for (let i = 0; i < 10; i++) {
    const r = await stripe(env, 'GET', 'payment_intents/search', {
      query: "metadata['pt_unique']:'1'",
      limit: 100,
      page,
    });
    for (const pi of r.data) {
      if ((pi.status === 'succeeded' || pi.status === 'processing') && pi.metadata?.pt_items) {
        for (const id of pi.metadata.pt_items.split(',')) if (id) sold.add(id);
      }
    }
    if (!r.has_more) break;
    page = r.next_page;
  }
  return sold;
}
