import { json, soldIds } from '../../lib/store.js';

// GET /api/sold -> {"sold":["meg-59-dive41", ...]}
export async function onRequestGet({ env }) {
  if (!env.STRIPE_SECRET_KEY) return json({ sold: [], configured: false });
  try {
    const sold = await soldIds(env);
    return json({ sold: [...sold] }, 200, { 'cache-control': 'public, max-age=30' });
  } catch (e) {
    return json({ sold: [], error: 'unavailable' }, 200);
  }
}
