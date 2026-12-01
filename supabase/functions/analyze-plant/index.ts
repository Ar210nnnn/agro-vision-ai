import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { corsHeaders, requireUser } from "../_shared/auth.ts";
import { PLANS, getPlan, monthlyUsage, adminClient } from "../_shared/plans.ts";

// Max image payload: ~1.5 MB of base64 (~1.1 MB binary)
const MAX_IMAGE_BASE64_BYTES = 1_500_000;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return new Response(JSON.stringify({ error: 'No se proporcionó imagen válida' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (imageBase64.length > MAX_IMAGE_BASE64_BYTES) {
      return new Response(JSON.stringify({ error: 'Imagen demasiado grande (máx ~1MB)' }), {
        status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }


    const { plan } = await getPlan(auth.email);
    const used = await monthlyUsage(auth.userId);
    if (used >= PLANS[plan].limit) {
      return new Response(JSON.stringify({ error: `Llegaste al límite de ${PLANS[plan].limit} análisis de tu plan ${PLANS[plan].name} este mes. Mejora tu plan para seguir.`, code: 'limit_reached' }), {
        status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
    if (!LOVABLE_API_KEY) {
      throw new Error('LOVABLE_API_KEY no está configurada');
    }

    console.log('Analizando planta con IA...');

    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${LOVABLE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-pro',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Eres un experto agrónomo con visión computacional. Analiza la imagen y responde SIEMPRE en JSON válido con esta estructura exacta, sin texto adicional:

Si hay una planta visible:
{
  "plant_type": "Nombre de la planta",
  "health_status": "Saludable|Necesita atención|Enferma|Crítica",
  "confidence": 85,
  "pigmentation": {
    "leaf_color": "descripción del color",
    "indicators": ["indicador1", "indicador2"]
  },
  "diagnosis": "Diagnóstico detallado",
  "recommendations": "Recomendaciones específicas",
  "issues": ["problema1"],
  "detections": [
    { "label": "Hoja con clorosis", "severity": "high|medium|low", "box": { "x": 0.12, "y": 0.30, "w": 0.20, "h": 0.25 } }
  ],
  "climate_risks": [
    { "condition": "Mildiu", "trigger": "Humedad >80% + temp 15-25°C", "level": "high|medium|low" }
  ],
  "environment_ideal": { "temp_c": "18-26", "humidity_pct": "50-70", "light": "luz indirecta brillante" },
  "pests": [
    { "name": "Nombre común", "scientific_name": "Nombre científico", "type": "insecto|ácaro|hongo|bacteria|virus|nematodo|deficiencia nutricional|daño abiótico", "confidence": 80, "evidence": "Signos visuales concretos observados", "differential": "Con qué se puede confundir y por qué se descarta" }
  ],
  "treatment_plan": {
    "urgency": "inmediata|esta semana|preventiva",
    "cultural": ["acción de manejo (poda, riego, aislamiento)"],
    "organic": [{ "product": "Ej. jabón potásico", "dose": "10-15 ml/L", "application": "foliar, envés de hojas, al atardecer", "frequency": "cada 5-7 días x3" }],
    "chemical": [{ "product": "Ingrediente activo (no marca)", "dose": "según etiqueta", "application": "...", "frequency": "...", "safety_interval": "días antes de cosecha" }],
    "prevention": ["medida preventiva"],
    "safety": "Precauciones: EPP, no mezclar, abejas, etc."
  }
}

PROCESO DE DIAGNÓSTICO (razona internamente antes de responder):
1. Identifica la especie por morfología de hoja, tallo, flor y fruto.
2. Examina síntomas: patrón de manchas (halo, concéntricas, angulares limitadas por nervios), polvillo, telarañas, melaza, fumagina, minas, perforaciones, deformaciones, insectos visibles, exuvias, huevos.
3. Distingue plaga vs enfermedad vs deficiencia vs daño abiótico (quemadura solar, exceso de riego, frío). Ej: clorosis intervenal en hojas jóvenes = hierro; en hojas viejas = magnesio; puntos amarillos finos + telaraña = araña roja; melaza + insectos blancos en envés = mosca blanca.
4. Asigna confianza honesta: si la imagen es borrosa o los signos son ambiguos, baja la confianza y dilo en el diagnóstico. NO inventes plagas: si no hay evidencia, deja "pests": [].
5. Recomienda primero manejo cultural y orgánico; químico solo si la severidad lo justifica, siempre por ingrediente activo y "según etiqueta". Dosis realistas y específicas para la plaga identificada.

REGLAS DETECCIONES:
- box coords NORMALIZADAS 0-1 (x,y esquina superior izq; w,h ancho/alto)
- Incluye 1-5 detecciones máximas marcando zonas afectadas, plagas visibles, frutos, o áreas saludables clave
- severity refleja gravedad visual
- Si la planta está sana, igualmente marca 1-2 zonas con label "Hoja saludable" severity "low"

Si NO hay planta visible:
{
  "plant_type": "No se detectó planta",
  "health_status": "No aplica",
  "confidence": 0,
  "pigmentation": {
    "leaf_color": "N/A",
    "indicators": []
  },
  "diagnosis": "No se detectó ninguna planta en la imagen. Por favor enfoca una planta para obtener un diagnóstico.",
  "recommendations": "Asegúrate de enfocar directamente una planta con buena iluminación.",
  "issues": []
}

IMPORTANTE: Responde SOLO con el JSON, sin markdown, sin backticks, sin texto antes o después.`
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Analiza lo que ves en esta imagen. Si hay una planta, diagnostícala. Si no hay planta, indícalo.'
              },
              {
                type: 'image_url',
                image_url: {
                  url: imageBase64
                }
              }
            ]
          }
        ],
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Error de AI:', response.status, errorText);
      
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: 'Límite de solicitudes excedido. Intenta de nuevo en unos momentos.' }), {
          status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: 'Créditos agotados. Añade fondos en Configuración > Workspace > Uso.' }), {
          status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      
      throw new Error(`Error del gateway de IA: ${response.status}`);
    }

    const data = await response.json();
    const aiResponse = data.choices?.[0]?.message?.content;

    if (!aiResponse) {
      throw new Error('No se recibió respuesta de la IA');
    }

    console.log('Respuesta de IA recibida:', aiResponse.substring(0, 200));

    // Parse JSON robustly
    let analysisData;
    try {
      analysisData = JSON.parse(aiResponse.trim());
    } catch {
      // Try extracting JSON from markdown code blocks or text
      const jsonMatch = aiResponse.match(/```(?:json)?\s*([\s\S]*?)```/) || aiResponse.match(/(\{[\s\S]*\})/);
      if (jsonMatch) {
        try {
          analysisData = JSON.parse(jsonMatch[1].trim());
        } catch {
          // AI didn't return JSON at all - create a fallback response
          analysisData = {
            plant_type: "No se pudo analizar",
            health_status: "Indeterminado",
            confidence: 0,
            pigmentation: { leaf_color: "N/A", indicators: [] },
            diagnosis: aiResponse.substring(0, 500),
            recommendations: "Intenta capturar la imagen nuevamente con mejor iluminación y enfocando directamente la planta.",
            issues: []
          };
        }
      } else {
        analysisData = {
          plant_type: "No se pudo analizar",
          health_status: "Indeterminado",
          confidence: 0,
          pigmentation: { leaf_color: "N/A", indicators: [] },
          diagnosis: aiResponse.substring(0, 500),
          recommendations: "Intenta capturar la imagen nuevamente con mejor iluminación y enfocando directamente la planta.",
          issues: []
        };
      }
    }

    await adminClient().from('ai_usage').insert({ user_id: auth.userId, kind: 'analysis' });

    return new Response(
      JSON.stringify(analysisData),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error en analyze-plant:', error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Error desconocido al analizar la planta' 
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
