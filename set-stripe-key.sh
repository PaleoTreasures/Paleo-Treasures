#!/bin/zsh
# Save the Stripe secret key to Cloudflare Pages (live site and preview).
# The key is typed at a hidden prompt, checked with Stripe first, and never
# written to disk or shown. Usage: ./set-stripe-key.sh
set -u
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

[[ -z "${CLOUDFLARE_API_TOKEN:-}" ]] && export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s cloudflare-api-token -w 2>/dev/null)"
[[ -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]] && export CLOUDFLARE_ACCOUNT_ID=688d5f8b5c78997a1eec3ebb55e93fd6
export WRANGLER_HIDE_BANNER=true
if [[ -z "$CLOUDFLARE_API_TOKEN" ]]; then echo "STOP: Cloudflare token not found in Keychain."; exit 1; fi
if ! command -v wrangler >/dev/null; then echo "STOP: wrangler is not installed."; exit 1; fi

read -rs "K?Paste Stripe secret key (hidden): "; echo
K="${K//[[:space:]]/}"
if [[ "$K" != rk_live_* && "$K" != sk_live_* ]]; then
  echo "STOP: that is not a live secret key (it must start with rk_live_ or sk_live_). Nothing saved."; unset K; exit 1
fi

R=$(curl -s "https://api.stripe.com/v1/checkout/sessions?limit=1" -u "$K:")
if ! print -r -- "$R" | grep -q '"object": "list"'; then
  echo "STOP: Stripe rejected this key. Nothing saved."; print -r -- "$R" | grep '"message"'; unset K R; exit 1
fi
echo "1/3 Stripe accepted the key ending in ${K[-4,-1]}."

n=2
for e in production preview; do
  OUT=$(printf %s "$K" | wrangler pages secret put STRIPE_SECRET_KEY --project-name paleo-treasures --env $e 2>&1)
  if [[ $? -ne 0 ]] || ! print -r -- "$OUT" | grep -qi "success"; then
    echo "STOP: saving to the $e site FAILED. Cloudflare said:"; print -r -- "$OUT" | tail -5; unset K OUT; exit 1
  fi
  echo "$n/3 Saved to the $e site."; n=$((n+1))
done
echo "DONE - key ending in ${K[-4,-1]} saved to both sites. Tell Claude: done ${K[-4,-1]}"
unset K R OUT
