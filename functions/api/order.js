import { json, stripe } from '../../lib/store.js';

// GET /api/order?session_id=cs_... -> {"paid":true|false,"status":"complete|open|expired"}
// Used by the thanks page so it only says "confirmed" when Stripe says the payment went through.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('session_id') || '';
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id) || !env.STRIPE_SECRET_KEY) return json({ paid: false, status: 'unknown' }, 400);
  try {
    const s = await stripe(env, 'GET', `checkout/sessions/${id}`);
    return json({ paid: s.payment_status === 'paid' || s.payment_status === 'no_payment_required', status: s.status, processing: s.status === 'complete' && s.payment_status === 'unpaid' });
  } catch (e) {
    return json({ paid: false, status: 'unknown' }, 502);
  }
}
