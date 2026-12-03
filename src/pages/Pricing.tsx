import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Crown, Loader2, Sprout, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

type Sub = { plan: 'free' | 'basico' | 'pro' | 'owner'; plan_name: string; used: number; limit: number; period_end: string | null; unlimited?: boolean };

const PLANS = [
  { key: 'free', name: 'Gratis', price: '0', icon: Sprout, limit: 5, features: ['5 análisis al mes', 'Chat experto', 'Historial'] },
  { key: 'basico', name: 'Básico', price: '8.99', icon: Zap, limit: 60, features: ['60 análisis al mes', 'Plan de tratamiento completo', 'Reportes PDF', 'Escáner de etiquetas'] },
  { key: 'pro', name: 'Pro', price: '39.99', icon: Crown, limit: 300, features: ['300 análisis al mes', 'Todo lo del Básico', 'Ideal para productores y cooperativas'], highlight: true },
] as const;

async function readError(error: any) {
  try { return (await error.context.json()).error ?? error.message; } catch { return error.message; }
}

const Pricing = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const [sub, setSub] = useState<Sub | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = async () => {
    const { data, error } = await supabase.functions.invoke('check-subscription');
    if (error) { toast.error(await readError(error)); return; }
    setSub(data);
  };

  useEffect(() => { if (user) refresh(); }, [user]);
  useEffect(() => { if (params.get('ok')) toast.success('¡Suscripción activada! Gracias.'); }, [params]);

  const subscribe = async (plan: string) => {
    if (!user) { navigate('/auth'); return; }
    setBusy(plan);
    const { data, error } = await supabase.functions.invoke('create-checkout', { body: { plan } });
    setBusy(null);
    if (error) { toast.error(await readError(error)); return; }
    window.location.href = data.url;
  };

  const manage = async () => {
    setBusy('portal');
    const { data, error } = await supabase.functions.invoke('customer-portal');
    setBusy(null);
    if (error) { toast.error(await readError(error)); return; }
    window.location.href = data.url;
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <Button variant="ghost" size="sm" onClick={() => navigate('/')} className="gap-1.5 mb-6"><ArrowLeft className="w-4 h-4" /> Volver</Button>
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight">Planes de AgroVision IA</h1>
          <p className="text-muted-foreground mt-2">Un agrónomo en tu bolsillo. Cancela cuando quieras.</p>
        </div>

        {user && sub && (
          <div className="bg-card border border-border rounded-2xl p-5 mb-8 max-w-xl mx-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Tu plan: <strong>{sub.plan_name}</strong></span>
              <span className="text-sm text-muted-foreground">{sub.unlimited ? 'Acceso ilimitado' : `${sub.used} / ${sub.limit} análisis este mes`}</span>
            </div>
            {!sub.unlimited && <Progress value={Math.min(100, (sub.used / sub.limit) * 100)} className="h-2" />}
            {sub.period_end && <p className="text-xs text-muted-foreground mt-2">Se renueva el {new Date(sub.period_end).toLocaleDateString('es-MX')}</p>}
            {sub.plan !== 'free' && (
              <Button variant="outline" size="sm" className="mt-3" onClick={manage} disabled={busy === 'portal'}>
                {busy === 'portal' && <Loader2 className="w-4 h-4 animate-spin mr-1" />}Administrar o cancelar suscripción
              </Button>
            )}
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-5">
          {PLANS.map(p => {
            const current = sub?.plan === p.key || (!sub && !user && false);
            const Icon = p.icon;
            return (
              <div key={p.key} className={`relative rounded-2xl border p-6 flex flex-col bg-card ${'highlight' in p && p.highlight ? 'border-primary shadow-lg shadow-primary/10' : 'border-border'}`}>
                {'highlight' in p && p.highlight && <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-[10px] font-bold uppercase bg-primary text-primary-foreground px-3 py-1 rounded-full">Más completo</span>}
                <Icon className="w-7 h-7 text-primary mb-3" />
                <h2 className="text-lg font-bold">{p.name}</h2>
                <p className="mt-2"><span className="text-3xl font-bold">${p.price}</span> <span className="text-sm text-muted-foreground">USD / mes</span></p>
                <ul className="mt-5 space-y-2 flex-1">
                  {p.features.map(f => <li key={f} className="text-sm flex gap-2"><Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />{f}</li>)}
                </ul>
                {p.key === 'free' ? (
                  <Button variant="outline" className="mt-6" disabled>{current ? 'Tu plan actual' : 'Incluido'}</Button>
                ) : (
                  <Button className="mt-6" onClick={() => subscribe(p.key)} disabled={!!busy || current || loading}>
                    {busy === p.key && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
                    {current ? 'Tu plan actual' : sub && sub.plan !== 'free' ? 'Cambiar a este plan' : 'Suscribirme'}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Pricing;
