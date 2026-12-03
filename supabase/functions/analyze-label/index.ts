// redeploy marker: gemini migration 2026-12-03
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { geminiChat, dataUrlToGeminiPart } from "../_shared/gemini.ts";

const MAX_IMAGE_BASE64_BYTES = 1_500_000;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const { imageBase64, plantContext } = await req.json();
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return new Response(JSON.stringify({ error: 'No se proporcionó imagen válida' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
      return new Response(JSON.stringify({ error: 'Imagen demasiado grande' }), {
        status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const imagePart = dataUrlToGeminiPart(imageBase64);
    if (!imagePart) {
      return new Response(JSON.stringify({ error: 'Formato de imagen no soportado' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const contextBlock = plantContext
      ? `\n\nCONTEXTO DE LA PLANTA DEL USUARIO (último diagnóstico):
- Planta: ${plantContext.plant_type || 'desconocida'}
- Estado de salud: ${plantContext.health_status || 'desconocido'}
- Diagnóstico: ${plantContext.diagnosis || 'sin datos'}
Debes evaluar si ESTE producto sirve para tratar/cuidar esta planta concreta, completando el bloque "cross_diagnosis".`
      : '\n\nNo hay contexto de planta. Deja "cross_diagnosis" con valores neutros.';

    const aiResponse = await geminiChat({
      systemPrompt: `Eres un experto en agroquímicos y agronomía. Analiza la etiqueta del producto agrícola y responde SIEMPRE en JSON válido con esta estructura EXACTA:

{
  "product_name": "Nombre comercial",
  "product_type": "Fertilizante|Pesticida|Herbicida|Fungicida|Insecticida|Bioestimulante|Otro",
  "active_ingredients": ["ingrediente activo + concentración"],
  "target_uses": ["uso 1", "uso 2"],
  "dosage": "Dosis recomendada con unidades (ej. 2-3 ml/L de agua)",
  "application_method": "Cómo aplicar",
  "frequency": "Cada cuánto aplicar",
  "safety_warnings": ["advertencia 1"],
  "protective_equipment": ["EPP"],
  "withdrawal_period": "Días o N/A",
  "compatible_crops": ["cultivos"],
  "expert_tips": "Consejos prácticos",
  "dose_ml_per_liter": 2.5,
  "liters_solution_per_m2": 0.1,
  "cross_diagnosis": {
    "is_suitable": true,
    "match_score": 85,
    "reason": "Por qué sirve o no para la planta del usuario",
    "recommended_dose_for_plant": "Ajuste de dosis específico",
    "warning": "Advertencia específica o vacío"
  },
  "organic_alternatives": [
    { "name": "Alternativa orgánica 1", "description": "Cómo se usa y por qué funciona" },
    { "name": "Alternativa orgánica 2", "description": "..." },
    { "name": "Alternativa orgánica 3", "description": "..." }
  ],
  "confidence": 85
}

REGLAS:
- "dose_ml_per_liter": número en ml de producto por litro de agua (extrae el valor central del rango). Si la dosis es g/L usa el mismo número. Si no aplica, 0.
- "liters_solution_per_m2": litros de solución preparada por m² (típico foliar: 0.1, suelo: 0.3). Si no aplica, 0.
- "cross_diagnosis": evalúa el producto contra la planta del usuario si se da contexto.
- "organic_alternatives": SIEMPRE 3 alternativas orgánicas/biológicas equivalentes.
${contextBlock}

Si NO es una etiqueta agrícola legible, devuelve product_name "No detectado", confidence 0, y arrays vacíos.
Responde SOLO JSON, sin markdown.`,
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Analiza esta etiqueta de producto agrícola.' },
            imagePart,
          ],
        },
      ],
      temperature: 0.2,
      jsonMode: true,
    });

    let parsed;
    try { parsed = JSON.parse(aiResponse.trim()); }
    catch {
      const m = aiResponse.match(/```(?:json)?\s*([\s\S]*?)```/) || aiResponse.match(/(\{[\s\S]*\})/);
      parsed = m ? JSON.parse(m[1].trim()) : { product_name: 'No detectado', confidence: 0, safety_warnings: ['No se pudo procesar'], expert_tips: aiResponse.substring(0, 300) };
    }

    return new Response(JSON.stringify(parsed), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('analyze-label error:', error);
    const msg = error instanceof Error ? error.message : 'Error desconocido';
    if (msg === 'GEMINI_RATE_LIMIT') {
      return new Response(JSON.stringify({ error: 'Límite de solicitudes excedido. Intenta en unos momentos.' }), {
        status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
