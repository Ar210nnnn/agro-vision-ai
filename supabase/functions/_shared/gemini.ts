// AI calls go through Lovable AI (built-in Gemini models), billed to workspace credits.
import { streamChatCompletion, GatewayError } from 'npm:@lovable.dev/ai-gateway@0.1.21';

export const GEMINI_TEXT_MODEL = 'google/gemini-3.8-flash';
export const GEMINI_VISION_MODEL = 'google/gemini-3.8-flash';

type Part = { text?: string; inline_data?: { mime_type: string; data: string } };

function toMessageContent(parts: Part[]) {
  return parts.map((p) => p.inline_data
    ? { type: 'image_url', image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } }
    : { type: 'text', text: p.text ?? '' });
}

/** Chat-style call. `contents` uses Gemini format ({role, parts}); returns the full text. */
export async function geminiChat(options: {
  systemPrompt: string;
  contents: Array<Record<string, unknown>>;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<string> {
  const messages = [
    { role: 'system', content: options.systemPrompt },
    ...options.contents.map((c) => ({
      role: c.role === 'model' ? 'assistant' : 'user',
      content: toMessageContent((c.parts as Part[]) ?? []),
    })),
  ];
  let text = '';
  try {
    // deno-lint-ignore no-explicit-any
    const stream: any = await streamChatCompletion({
      model: (options.model ?? GEMINI_TEXT_MODEL) as 'google/gemini-3.8-flash',
      messages,
      temperature: options.temperature ?? 0.3,
      ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
      ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
    // deno-lint-ignore no-explicit-any
    } as any);
    for await (const ev of stream) {
      const d = ev?.choices?.[0]?.delta?.content;
      if (typeof d === 'string') text += d;
    }
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error('AI gateway error', e.code, e.httpStatus, e.message);
      if (e.httpStatus === 429) throw new Error('GEMINI_RATE_LIMIT');
      if (e.httpStatus === 402) throw new Error('GEMINI_CREDIT');
    }
    throw e;
  }
  if (!text) throw new Error('Sin respuesta de la IA');
  return text;
}

export function dataUrlToGeminiPart(dataUrl: string): Record<string, unknown> | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { inline_data: { mime_type: match[1], data: match[2] } };
}
