import { corsHeaders, requireUser } from '../_shared/auth.ts';
import { findCustomerId, stripe } from '../_shared/plans.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;
  try {
    const customerId = await findCustomerId(auth.email);
    if (!customerId) throw new Error('No tienes una suscripción');
    const origin = req.headers.get('origin') ?? 'https://plant-whisperer-ai-13.lovable.app';
    const s = await stripe('billing_portal/sessions', { method: 'POST', form: { customer: customerId, return_url: `${origin}/planes` } });
    return new Response(JSON.stringify({ url: s.url }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String((e as Error).message) }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
