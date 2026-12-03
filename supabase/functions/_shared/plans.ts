import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

// Monthly AI analysis limits per plan. The owner plan ('owner') is unlimited.
export const PLANS = {
  free: { name: 'Gratis', limit: 5, priceId: null as string | null },
  basico: { name: 'Básico', limit: 60, priceId: 'price_1Uhsog3Xb2Acs8PRhZH9JwSX' },
  pro: { name: 'Pro', limit: 300, priceId: 'price_1Uhsoj3Xb2Acs8PRgncdOxP1' },
  owner: { name: 'Dueño', limit: Number.MAX_SAFE_INTEGER, priceId: null as string | null },
} as const;
export type PlanKey = keyof typeof PLANS;

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

/**
 * Resolves the caller's plan. The database is the source of truth:
 * profiles.plan ('free' | 'basico' | 'pro' | 'owner'). The owner plan bypasses Stripe entirely.
 */
export async function getPlan(userId: string, email: string | null): Promise<{ plan: PlanKey; periodEnd: string | null }> {
  const { data, error } = await adminClient()
    .from('profiles')
    .select('plan, is_owner, plan_renews_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (!error && data?.is_owner) {
    return { plan: 'owner', periodEnd: data.plan_renews_at ?? null };
  }
  if (!error && data?.plan === 'pro') {
    return { plan: 'pro', periodEnd: data.plan_renews_at ?? null };
  }

  // Fall back to Stripe subscription (kept for existing paid customers)
  if (email) {
    try {
      const { getStripePlan } = await import('./stripe.ts');
      const stripePlan = await getStripePlan(email);
      if (stripePlan.plan !== 'free') return stripePlan;
    } catch (e) {
      console.error('Stripe lookup failed:', e);
    }
  }
  return { plan: (data?.plan as PlanKey) ?? 'free', periodEnd: data?.plan_renews_at ?? null };
}

export async function monthlyUsage(userId: string): Promise<number> {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const { count, error } = await adminClient().from('ai_usage').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', start.toISOString());
  if (error) throw error;
  return count ?? 0;
}
