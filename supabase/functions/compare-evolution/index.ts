// redeploy marker: gemini migration 2026-12-03
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { geminiChat, dataUrlToGeminiPart } from "../_shared/gemini.ts";

const MAX_SCANS = 5;
const MAX_FIELD_LEN = 500;
const sanitize = (v: unknown) =>
  String(v ?? '').replace(/[\r\n`]/g, ' ').slice(0, MAX_FIELD_LEN);

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const { plant_type, scans } = await req.json();
    if (!Array.isArray(scans) || scans.length < 2) {
      return new Response(JSON.stringify({ error: 'Se necesitan al menos 2 escaneos' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    const limitedScans = scans.slice(0, MAX_SCANS);
    const safePlantType = sanitize(plant_type) || 'Planta';

    const timeline = limitedScans.map((s: any, i: number) =>
      `Escaneo #${i + 1} (${sanitize(s.date)}): salud="${sanitize(s.health)}" | diagnóstico="${sanitize(s.diagnosis)}"`
    ).join('\n');

    const parts: Record<string, unknown>[] = [
      { text: `Planta: ${safePlantType}\n\nHistorial cronológico:\n${timeline}\n\nCompara y dime si la planta mejora, empeora o se mantiene estable a lo largo del tiempo. Responde SOLO con JSON: { "trend": "better"|"worse"|"stable", "analysis": "explicación breve (2-3 frases) de la tendencia, qué cambió y qué hacer ahora" }` },
    ];

    limitedScans.forEach((s: any) => {
      if (s.image && typeof s.image === 'string' && s.image.startsWith('data:')) {
        const part = dataUrlToGeminiPart(s.image);
        if (part) parts.push(part);
      }
    });

    const raw = await geminiChat({
      systemPrompt: 'Eres un agrónomo experto comparando evolución de plantas. Responde SOLO JSON válido sin markdown.',
      contents: [{ role: 'user', parts }],
      temperature: 0.3,
      jsonMode: true,
    });

    let parsed: { trend: string; analysis: string };
    try {
      parsed = JSON.parse(raw.trim());
    } catch {
      const m = raw.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : { trend: 'stable', analysis: raw.slice(0, 400) };
    }

    return new Response(JSON.stringify(parsed), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('compare-evolution error:', e);
    const msg = e instanceof Error ? e.message : 'Error desconocido';
    if (msg === 'GEMINI_RATE_LIMIT') {
      return new Response(JSON.stringify({ error: 'Límite de IA. Espera unos segundos.' }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ error: msg }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
