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

export { stripe, findCustomerId } from './stripe.ts';

/**
 * Resolves the caller's plan. Owner role (public.user_roles, server-managed) is unlimited;
 * paid plans come from the user's active Stripe subscription.
 */
export async function getPlan(userId: string, email: string | null): Promise<{ plan: PlanKey; periodEnd: string | null }> {
  const { data: role } = await adminClient()
    .from('user_roles').select('role').eq('user_id', userId).eq('role', 'owner').maybeSingle();
  if (role) return { plan: 'owner', periodEnd: null };
  if (email) {
    try {
      const { getStripePlan } = await import('./stripe.ts');
      const r = await getStripePlan(email);
      return { plan: r.plan, periodEnd: r.periodEnd };
    } catch (e) {
      console.error('Stripe lookup failed:', e);
    }
  }
  return { plan: 'free', periodEnd: null };
}

export async function monthlyUsage(userId: string): Promise<number> {
  const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
  const { count, error } = await adminClient().from('ai_usage').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', start.toISOString());
  if (error) throw error;
  return count ?? 0;
}
