import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { corsHeaders, requireUser } from "../_shared/auth.ts";

const MAX_MESSAGE_LEN = 2000;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const { conversationId, message } = await req.json();

    if (!conversationId || typeof conversationId !== 'string' ||
        !message || typeof message !== 'string') {
      return new Response(JSON.stringify({ error: 'Faltan parámetros válidos' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (message.length > MAX_MESSAGE_LEN) {
      return new Response(JSON.stringify({ error: `Mensaje demasiado largo (máx ${MAX_MESSAGE_LEN} caracteres)` }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }


    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
    
    if (!LOVABLE_API_KEY) {
      throw new Error('LOVABLE_API_KEY no está configurada');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Verify conversation ownership
    const { data: conv } = await supabase
      .from('chat_conversations')
      .select('user_id')
      .eq('id', conversationId)
      .maybeSingle();
    if (!conv || conv.user_id !== auth.userId) {
      return new Response(JSON.stringify({ error: 'Conversación no encontrada' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Get message history
    const { data: history } = await supabase
      .from('chat_messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(20);

    const messages = [
      {
        role: 'system',
        content: `Eres un experto agrónomo y fitopatólogo con más de 20 años de experiencia. Proporciona asesoramiento profesional sobre:
- Diagnóstico de enfermedades y plagas en plantas
- Tratamientos orgánicos y químicos
- Necesidades de riego, luz, nutrientes y suelo
- Identificación de especies vegetales
- Prevención de problemas fitosanitarios
- Técnicas de cultivo y cosecha

Para plagas y enfermedades: identifica primero con base en los síntomas descritos (patrón de manchas, insectos, melaza, telarañas, parte afectada), menciona el diagnóstico diferencial y pregunta los datos que falten. En tratamientos, prioriza manejo cultural y orgánico/biológico con dosis concretas (ej. ml/L), forma y frecuencia de aplicación; si hace falta químico, indica el ingrediente activo (no marcas), "dosis según etiqueta", plazo de seguridad antes de cosecha y equipo de protección. Nunca inventes datos.

Responde de manera clara, práctica y amigable. Usa emojis ocasionalmente para hacer la conversación más agradable. Si no estás seguro, recomienda consultar con un especialista local.`
      },
      ...(history || []).map((msg: any) => ({
        role: msg.role,
        content: msg.content
      })),
      { role: 'user', content: message }
    ];

    // Call Lovable AI Gateway
    const aiResponse = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${LOVABLE_API_KEY}`
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages,
        temperature: 0.7,
        max_tokens: 1500
      })
    });

    if (!aiResponse.ok) {
      const errText = await aiResponse.text();
      console.error('AI error:', aiResponse.status, errText);
      
      if (aiResponse.status === 429) {
        return new Response(JSON.stringify({ error: 'Límite de solicitudes excedido. Intenta en unos momentos.' }), {
          status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      if (aiResponse.status === 402) {
        return new Response(JSON.stringify({ error: 'Créditos agotados. Añade fondos en tu workspace.' }), {
          status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      
      throw new Error(`Error del gateway: ${aiResponse.status}`);
    }

    const aiData = await aiResponse.json();
    const assistantMessage = aiData.choices?.[0]?.message?.content;

    if (!assistantMessage) {
      throw new Error('No se recibió respuesta de la IA');
    }

    // Save assistant response
    const { error: saveError } = await supabase
      .from('chat_messages')
      .insert({
        conversation_id: conversationId,
        role: 'assistant',
        content: assistantMessage
      });

    if (saveError) {
      console.error('Error saving message:', saveError);
    }

    return new Response(
      JSON.stringify({ success: true, message: assistantMessage }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Error en expert-chat:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Error desconocido' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
