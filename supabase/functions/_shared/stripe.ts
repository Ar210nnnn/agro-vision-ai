// Stripe helpers: only used for paid customer subscriptions and checkout.
// Plan limits and owner access are resolved from the database in plans.ts.

export interface StripePlanResult {
  plan: 'free' | 'basico' | 'pro';
  customerId: string | null;
  periodEnd: string | null;
}

export const STRIPE_PRICE_IDS = {
  basico: 'price_1Uhsog3Xb2Acs8PRhZH9JwSX',
  pro: 'price_1Uhsoj3Xb2Acs8PRgncdOxP1',
} as const;

export async function stripe(path: string, init: { method?: string; form?: Record<string, string> } = {}) {
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  if (!key) throw new Error('STRIPE_SECRET_KEY no está configurada');
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    ...(init.form ? { body: new URLSearchParams(init.form).toString() } : {}),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path} [${res.status}]: ${body?.error?.message ?? ''}`);
  return body;
}

export async function findCustomerId(email: string | null): Promise<string | null> {
  if (!email) return null;
  const r = await stripe(`customers?limit=1&email=${encodeURIComponent(email)}`);
  return r.data?.[0]?.id ?? null;
}

export async function getStripePlan(email: string | null): Promise<StripePlanResult> {
  const customerId = await findCustomerId(email);
  if (!customerId) return { plan: 'free', customerId: null, periodEnd: null };
  const subs = await stripe(`subscriptions?customer=${customerId}&status=active&limit=10`);
  let best: 'free' | 'basico' | 'pro' = 'free';
  let periodEnd: string | null = null;
  for (const s of subs.data ?? []) {
    for (const it of s.items?.data ?? []) {
      const pid = it.price?.id;
      const k = pid === STRIPE_PRICE_IDS.pro ? 'pro' : pid === STRIPE_PRICE_IDS.basico ? 'basico' : null;
      if (k === 'pro' || (k === 'basico' && best === 'free')) {
        best = k;
        const end = it.current_period_end ?? s.current_period_end;
        periodEnd = end ? new Date(end * 1000).toISOString() : null;
      }
    }
  }
  return { plan: best, customerId, periodEnd };
}
