import { corsHeaders, requireUser } from '../_shared/auth.ts';
import { PLANS, findCustomerId, stripe } from '../_shared/plans.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;
  try {
    const { plan } = await req.json();
    if (plan !== 'basico' && plan !== 'pro') throw new Error('Plan inválido');
    if (!auth.email) throw new Error('Tu cuenta no tiene correo');
    const origin = req.headers.get('origin') ?? 'https://plant-whisperer-ai-13.lovable.app';
    const customerId = await findCustomerId(auth.email);
    const form: Record<string, string> = {
      mode: 'subscription',
      'line_items[0][price]': PLANS[plan as 'basico' | 'pro'].priceId!,
      'line_items[0][quantity]': '1',
      success_url: `${origin}/planes?ok=1`,
      cancel_url: `${origin}/planes`,
      client_reference_id: auth.userId,
    };
    if (customerId) form.customer = customerId; else form.customer_email = auth.email;
    const session = await stripe('checkout/sessions', { method: 'POST', form });
    return new Response(JSON.stringify({ url: session.url }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: String((e as Error).message) }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
