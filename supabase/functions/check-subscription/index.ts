// redeploy marker: gemini migration 2026-12-03
import { corsHeaders, requireUser } from '../_shared/auth.ts';
import { PLANS, getPlan, monthlyUsage } from '../_shared/plans.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;
  try {
    const { plan, periodEnd } = await getPlan(auth.userId, auth.email);
    const used = await monthlyUsage(auth.userId);
    const unlimited = plan === 'owner';
    return new Response(JSON.stringify({
      plan,
      plan_name: PLANS[plan].name,
      used: unlimited ? 0 : used,
      limit: PLANS[plan].limit,
      period_end: periodEnd,
      unlimited,
    }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String((e as Error).message) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
