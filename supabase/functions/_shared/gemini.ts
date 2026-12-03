import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

export const GEMINI_TEXT_MODEL = 'gemini-2.5-flash';

export const GEMINI_VISION_MODEL = 'gemini-2.5-flash';

let cachedKey: string | null = null;

/**
 * Resolves the Gemini API key: env var first, then the private app_secrets table
 * (cached per instance) as fallback.
 */
export async function getGeminiApiKey(): Promise<string> {
  if (cachedKey) return cachedKey;
  const envKey = Deno.env.get('GEMINI_API_KEY');
  if (envKey) {
    cachedKey = envKey;
    return envKey;
  }
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await client
    .schema('private')
    .from('app_secrets')
    .select('value')
    .eq('name', 'GEMINI_API_KEY')
    .maybeSingle();
  if (!error && data?.value) {
    cachedKey = data.value;
    return data.value;
  }
  throw new Error('GEMINI_API_KEY no está configurada');
}

/**
 * Calls the Gemini API with a chat-style prompt. Returns the raw text response.
 * Images are passed as inline base64 data parts (data URL with mime type).
 */
export async function geminiChat(options: {
  systemPrompt: string;
  contents: Array<Record<string, unknown>>;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<string> {
  const apiKey = await getGeminiApiKey();

  const model = options.model ?? GEMINI_TEXT_MODEL;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: options.systemPrompt }] },
        contents: options.contents,
        generationConfig: {
          temperature: options.temperature ?? 0.3,
          maxOutputTokens: options.maxTokens ?? 8192,
          ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    console.error(`Gemini error ${res.status}: ${text.slice(0, 500)}`);
    if (res.status === 429) throw new Error('GEMINI_RATE_LIMIT');
    if (res.status === 402 || res.status === 403) throw new Error('GEMINI_CREDIT');
    throw new Error(`GEMINI_ERROR_${res.status}`);
  }

  const data = await res.json();
  const text: string | undefined = data.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? '')
    .join('');
  if (!text) throw new Error('Sin respuesta de Gemini');
  return text;
}

/**
 * Parses a data URL (data:image/jpeg;base64,...) into Gemini inline format.
 * Returns null for non-image or oversized payloads.
 */
export function dataUrlToGeminiPart(dataUrl: string): Record<string, unknown> | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return {
    inline_data: { mime_type: match[1], data: match[2] },
  };
}
