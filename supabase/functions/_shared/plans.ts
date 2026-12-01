import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

// Monthly AI analysis limits per plan. Prices live in Stripe.
export const PLANS = {
  free: { name: 'Gratis', limit: 5, priceId: null as string | null },
  basico: { name: 'Básico', limit: 60, priceId: 'price_1Uhsog3Xb2Acs8PRhZH9JwSX' },
  pro: { name: 'Pro', limit: 300, priceId: 'price_1Uhsoj3Xb2Acs8PRgncdOxP1' },
} as const;
export type PlanKey = keyof typeof PLANS;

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

export async function getPlan(email: string | null): Promise<{ plan: PlanKey; customerId: string | null; periodEnd: string | null }> {
  const customerId = await findCustomerId(email);
  if (!customerId) return { plan: 'free', customerId: null, periodEnd: null };
  const subs = await stripe(`subscriptions?customer=${customerId}&status=active&limit=10`);
  let best: PlanKey = 'free'; let periodEnd: string | null = null;
  for (const s of subs.data ?? []) {
    for (const it of s.items?.data ?? []) {
      const pid = it.price?.id;
      const k = pid === PLANS.pro.priceId ? 'pro' : pid === PLANS.basico.priceId ? 'basico' : null;
      if (k && PLANS[k].limit > PLANS[best].limit) {
        best = k;
        const end = it.current_period_end ?? s.current_period_end;
        periodEnd = end ? new Date(end * 1000).toISOString() : null;
      }
    }
  }
  return { plan: best, customerId, periodEnd };
}

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

export async function monthlyUsage(userId: string): Promise<number> {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const { count, error } = await adminClient().from('ai_usage').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', start.toISOString());
  if (error) throw error;
  return count ?? 0;
}
