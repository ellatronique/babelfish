import { buildUserMessage, NOTE_KINDS, RESULT_SCHEMA, SYSTEM_PROMPT, type Note, type PolishResult } from './prompt';
import type { Settings } from './settings';

// The browser calls OpenRouter directly. No proxy, no backend: the key and the message
// go from this device to openrouter.ai and nowhere else.
const API = 'https://openrouter.ai/api/v1';
const TIMEOUT_MS = 45_000;

export class PolishError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

type FormatMode = 'json_schema' | 'json_object' | 'none';

function responseFormat(mode: FormatMode) {
  if (mode === 'json_schema') return { type: 'json_schema', json_schema: { name: 'babelfish_result', strict: true, schema: RESULT_SCHEMA } };
  if (mode === 'json_object') return { type: 'json_object' };
  return undefined;
}

async function call(s: Settings, user: string, mode: FormatMode, signal: AbortSignal) {
  const body: Record<string, unknown> = {
    model: s.model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: user },
    ],
    temperature: s.polish === 'light' ? 0.2 : 0.5,
    max_tokens: 1500,
  };
  const rf = responseFormat(mode);
  if (rf) body.response_format = rf;

  return fetch(`${API}/chat/completions`, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${s.apiKey}`,
      'Content-Type': 'application/json',
      // Optional OpenRouter attribution headers. They reveal only the app's URL and name.
      'HTTP-Referer': location.origin,
      'X-Title': 'Babelfish',
    },
    body: JSON.stringify(body),
  });
}

function friendlyError(status: number, detail: string): string {
  if (status === 401) return 'OpenRouter rejected the API key. Check it in Settings.';
  if (status === 402) return 'Your OpenRouter account is out of credits (or this model needs credits).';
  if (status === 429) return 'Rate limited. Free models are busy a lot; wait a bit or pick a paid model.';
  if (status === 404) return `Model not found or unavailable: ${detail}`;
  if (status >= 500) return 'OpenRouter or the model provider had a wobble. Try again.';
  return detail || `Request failed (${status}).`;
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return j?.error?.message ?? JSON.stringify(j);
  } catch {
    return res.statusText;
  }
}

export async function polish(s: Settings, draft: string, theirMessage: string, outer?: AbortSignal): Promise<PolishResult> {
  if (!s.apiKey) throw new PolishError('Add your OpenRouter API key in Settings first.');
  const user = buildUserMessage(s, draft, theirMessage);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), TIMEOUT_MS);
  outer?.addEventListener('abort', () => ctrl.abort(outer.reason));

  try {
    // Strict schema first. Some models/providers refuse response_format; step down once per level.
    const modes: FormatMode[] = ['json_schema', 'json_object', 'none'];
    let lastStatus = 0;
    let lastDetail = '';
    for (const mode of modes) {
      const res = await call(s, user, mode, ctrl.signal);
      if (res.ok) {
        const data = await res.json();
        // OpenRouter can return 200 with an error object (e.g. upstream failure mid-route).
        if (data?.error) throw new PolishError(friendlyError(data.error.code ?? 500, data.error.message));
        const content: string = data?.choices?.[0]?.message?.content ?? '';
        return normalise(parseJson(content), draft);
      }
      lastStatus = res.status;
      lastDetail = await errorDetail(res);
      // Only a 400 that smells like "this model can't do structured output" is worth a retry.
      if (!(res.status === 400 && /response_format|json|schema|structured/i.test(lastDetail))) break;
    }
    throw new PolishError(friendlyError(lastStatus, lastDetail), lastStatus);
  } catch (e) {
    if (e instanceof PolishError) throw e;
    if ((e as Error)?.name === 'AbortError' || (e as Error)?.name === 'TimeoutError') {
      throw new PolishError(ctrl.signal.reason?.name === 'TimeoutError' ? 'The model took too long. Try again or pick a faster model.' : 'Cancelled.');
    }
    throw new PolishError(navigator.onLine ? `Network error: ${(e as Error).message}` : "You're offline. Polishing needs a connection.");
  } finally {
    clearTimeout(timer);
  }
}

/** Pulls the first JSON object out of a reply, tolerating code fences or chatter around it. */
function parseJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new PolishError("The model's reply wasn't valid JSON. Try again, or try another model.");
  }
}

/** Never trust model output shape: coerce into something the UI can always render. */
function normalise(raw: unknown, draft: string): PolishResult {
  const r = (raw ?? {}) as Record<string, unknown>;
  const polished = typeof r.polished === 'string' && r.polished.trim() ? r.polished : '';
  if (!polished) throw new PolishError('The model returned an empty message. Try again.');
  const notes: Note[] = Array.isArray(r.notes)
    ? r.notes
        .filter((n): n is Record<string, unknown> => !!n && typeof n === 'object')
        .map((n) => ({
          from: String(n.from ?? ''),
          to: String(n.to ?? ''),
          kind: (NOTE_KINDS as readonly string[]).includes(String(n.kind)) ? (n.kind as Note['kind']) : 'word-choice',
          why: String(n.why ?? ''),
        }))
        .filter((n) => n.from !== n.to || n.why)
        .slice(0, 12)
    : [];
  return {
    polished,
    notes: polished.trim() === draft.trim() && notes.length === 0 ? [] : notes,
    voice: typeof r.voice === 'string' ? r.voice : '',
    heads_up: typeof r.heads_up === 'string' ? r.heads_up : '',
  };
}

export interface ModelInfo {
  id: string;
  name: string;
  free: boolean;
}

/** Public endpoint, no key needed. Used to fill the model picker. */
export async function listModels(): Promise<ModelInfo[]> {
  const res = await fetch(`${API}/models`);
  if (!res.ok) throw new Error(`models ${res.status}`);
  const { data } = await res.json();
  return (data as { id: string; name: string; pricing?: { prompt?: string; completion?: string }; architecture?: { output_modalities?: string[] } }[])
    .filter((m) => !m.id.endsWith(':batch'))
    .filter((m) => !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text'))
    .map((m) => ({
      id: m.id,
      name: m.name,
      free: m.id.endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
