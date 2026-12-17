// Everything lives in localStorage on this device. Nothing is synced anywhere.

export type Register = 'dating' | 'casual' | 'pro';
export type Polish = 'light' | 'natural';
/** Drives grammatical agreement (e.g. French "contente"/"content"). "unset" must never mean masculine. */
export type Gender = 'unset' | 'woman' | 'man' | 'nonbinary';

export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'nonbinary', label: 'Non-binary' },
  { value: 'unset', label: 'Not set' },
];

export interface Settings {
  apiKey: string;
  model: string;
  nativeLanguage: string; // the voice anchor language/dialect
  targetLanguage: string;
  voice: string; // free-text description of how the user sounds
  register: Register;
  polish: Polish;
  keepImperfections: boolean;
  myGender: Gender; // the writer
  theirGender: Gender; // the person being written to
  largeText: boolean;
}

export const DEFAULT_MODEL = 'anthropic/claude-haiku-5.5';

/** Hand-picked shortlist shown first in the model picker. The live OpenRouter list is appended below it. */
export const SUGGESTED_MODELS: { id: string; label: string }[] = [
  { id: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5 (fast, cheap, default)' },
  { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5 (best ear for humour)' },
  { id: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'openai/gpt-5.6-luna', label: 'GPT-5.6 Luna (cheap)' },
  { id: 'z-ai/glm-5.3:free', label: 'GLM 5.3 (free, rate limited)' },
  { id: 'meta/muse-ember-1.1:free', label: 'Muse Ember 1.1 (free, rate limited)' },
];

export const VOICE_PRESETS: { label: string; text: string }[] = [
  { label: 'Dry British', text: 'Dry, deadpan British humour. Understatement, self-deprecation, light sarcasm. Never gushing.' },
  { label: 'Warm casual', text: 'Warm, friendly, relaxed. Kind without being soppy. Short sentences.' },
  { label: 'Playful banter', text: 'Cheeky, teasing, quick. Likes a callback joke and a bit of flirty back-and-forth.' },
];

export const DEFAULTS: Settings = {
  apiKey: '',
  model: DEFAULT_MODEL,
  nativeLanguage: 'British English (Manchester)',
  targetLanguage: 'French (France)',
  voice: VOICE_PRESETS[0].text,
  register: 'dating',
  polish: 'natural',
  keepImperfections: false,
  myGender: 'unset',
  theirGender: 'unset',
  largeText: false,
};

const KEY = 'babelfish.settings.v1';
const DRAFT_KEY = 'babelfish.draft.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export interface Draft {
  text: string;
  context: string; // the message being replied to (optional)
}

export function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? { text: '', context: '', ...JSON.parse(raw) } : { text: '', context: '' };
  } catch {
    return { text: '', context: '' };
  }
}

export function saveDraft(d: Draft) {
  if (!d.text && !d.context) localStorage.removeItem(DRAFT_KEY);
  else localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
}

/** Wipes everything Babelfish has stored on this device. */
export function forgetEverything() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(DRAFT_KEY);
}
