import { buildUserMessage, NOTE_KINDS, RESULT_SCHEMA, SYSTEM_PROMPT, type Note, type PolishResult } from './prompt';
import type { Settings } from './settings';

// The browser calls OpenRouter directly. No proxy, no backend: the key and the message
// go from this device to openrouter.ai and nowhere else.
const API = 'https://openrouter.ai/api/v1';
const TIMEOUT_MS = 45_000;

export class PolishError extends Error {
  status?: number;
  /** Diagnostic summary of what the model sent back, for the "Copy error details" button. Never contains the API key. */
  debug?: string;
  constructor(message: string, status?: number, debug?: string) {
    super(message);
    this.status = status;
    this.debug = debug;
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
    // Generous: some models spend part of this on hidden reasoning before writing the JSON.
    max_tokens: 4000,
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
        const choice = data?.choices?.[0];
        const content = extractContent(choice?.message);
        const parsed = parseJson(content) ?? parseJson(typeof choice?.message?.reasoning === 'string' ? choice.message.reasoning : '');
        if (parsed === undefined) {
          const debug = describeReply(s.model, mode, choice, content);
          if (choice?.finish_reason === 'length') {
            throw new PolishError('The model ran out of room before finishing its answer. Try again, or pick another model.', 200, debug);
          }
          throw new PolishError("The model's reply wasn't valid JSON. Try again, or try another model.", 200, debug);
        }
        return normalise(parsed, draft);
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

type Message = { content?: unknown; reasoning?: unknown; tool_calls?: { function?: { arguments?: unknown } }[] } | undefined;

/**
 * Gets the reply text wherever the provider put it: a plain string, a list of content parts,
 * or (for providers that implement JSON mode with tools) a tool call's arguments.
 */
function extractContent(msg: Message): string {
  const c = msg?.content;
  if (typeof c === 'string' && c.trim()) return c;
  if (Array.isArray(c)) {
    const text = c
      .map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (text) return text;
  }
  const args = msg?.tool_calls?.[0]?.function?.arguments;
  if (typeof args === 'string') return args;
  if (args && typeof args === 'object') return JSON.stringify(args);
  return '';
}

/**
 * Finds the first complete JSON object in a reply and parses it. Tolerates code fences,
 * chatter before or after, and raw line breaks inside strings (common when the message has
 * several lines). Returns undefined when there is no usable object.
 */
export function parseJson(text: string): unknown {
  if (!text) return undefined;
  const start = text.indexOf('{');
  if (start < 0) return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let out = '';
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      else if (ch === '\n') {
        out += '\\n';
        continue;
      } else if (ch === '\r') {
        out += '\\r';
        continue;
      } else if (ch === '\t') {
        out += '\\t';
        continue;
      }
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(out + ch);
        } catch {
          return undefined;
        }
      }
    }
    out += ch;
  }
  return undefined; // never closed: the reply was cut off
}

/** A short, key-free description of an unusable reply, for bug reports. */
function describeReply(model: string, mode: FormatMode, choice: any, content: string): string {
  const msg = choice?.message ?? {};
  const shape = Array.isArray(msg.content) ? 'array' : msg.content === null ? 'null' : typeof msg.content;
  return [
    `model: ${model}`,
    `format: ${mode}`,
    `finish_reason: ${choice?.finish_reason ?? '?'} (native: ${choice?.native_finish_reason ?? '?'})`,
    `content: ${shape}, ${content.length} chars`,
    `reasoning: ${typeof msg.reasoning === 'string' ? `${msg.reasoning.length} chars` : 'none'}`,
    `tool_calls: ${Array.isArray(msg.tool_calls) ? msg.tool_calls.length : 0}`,
    `start: ${JSON.stringify(content.slice(0, 160))}`,
    `end: ${JSON.stringify(content.slice(-80))}`,
  ].join('\n');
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
