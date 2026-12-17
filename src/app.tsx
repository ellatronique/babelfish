import { useEffect, useRef, useState } from 'preact/hooks';
import { polish, PolishError } from './lib/openrouter';
import type { PolishResult } from './lib/prompt';
import { GENDER_OPTIONS, loadDraft, loadSettings, saveDraft, saveSettings, type Register, type Settings } from './lib/settings';
import { SettingsSheet } from './components/SettingsSheet';
import { ResultCard } from './components/ResultCard';
import { Segmented } from './components/Segmented';

const REGISTERS: { value: Register; label: string }[] = [
  { value: 'dating', label: 'Dating · tu' },
  { value: 'casual', label: 'Casual · tu' },
  { value: 'pro', label: 'Pro · vous' },
];

/** Text shared into the app via the Web Share Target (Android) arrives as ?text=... */
function takeSharedText(): string {
  const p = new URLSearchParams(location.search);
  const shared = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join(' ').trim();
  if (shared) history.replaceState(null, '', location.pathname);
  return shared;
}

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [draft, setDraft] = useState(() => {
    const d = loadDraft();
    const shared = takeSharedText();
    return shared ? { ...d, text: shared } : d;
  });
  const [showContext, setShowContext] = useState(() => !!draft.context);
  const [result, setResult] = useState<{ draft: string; data: PolishResult } | null>(null);
  const [error, setError] = useState('');
  const [errorDebug, setErrorDebug] = useState('');
  const [debugCopied, setDebugCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(() => !loadSettings().apiKey);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveDraft(draft), [draft]);
  useEffect(() => {
    document.documentElement.classList.toggle('large-text', settings.largeText);
  }, [settings.largeText]);
  useEffect(() => {
    const onUpdate = (e: Event) => setUpdate((e as CustomEvent<ServiceWorker>).detail);
    window.addEventListener('babelfish:update', onUpdate);
    return () => window.removeEventListener('babelfish:update', onUpdate);
  }, []);

  const patch = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }));

  async function run() {
    if (busy) {
      abortRef.current?.abort();
      return;
    }
    if (!draft.text.trim()) return;
    if (!settings.apiKey) {
      setSettingsOpen(true);
      return;
    }
    setBusy(true);
    setError('');
    setErrorDebug('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const sent = draft.text;
    try {
      const data = await polish(settings, sent, showContext ? draft.context : '', ctrl.signal);
      setResult({ draft: sent, data });
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) {
      setError(e instanceof PolishError ? e.message : String(e));
      setErrorDebug(e instanceof PolishError && e.debug ? e.debug : '');
      setDebugCopied(false);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      run();
    }
  }

  function clearAll() {
    setDraft({ text: '', context: '' });
    setResult(null);
    setError('');
    setErrorDebug('');
  }

  return (
    <div class="app">
      {update && (
        <div class="banner" role="status">
          New version ready.
          <button class="btn small" onClick={() => update.postMessage('skip-waiting')}>
            Update
          </button>
        </div>
      )}

      <header class="topbar">
        <h1>
          Babelfish <span class="sub">Context en chantier</span>
        </h1>
        <button class="icon-btn" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm8.6 4.6-.1-1.1 2-1.6-2-3.4-2.4.9a8 8 0 0 0-1.9-1.1L15.8 4h-3.9l-.4 2.6c-.7.3-1.3.6-1.9 1.1l-2.4-.9-2 3.4 2 1.6a7 7 0 0 0 0 2.2l-2 1.6 2 3.4 2.4-.9c.6.5 1.2.8 1.9 1.1l.4 2.6h3.9l.4-2.6c.7-.3 1.3-.6 1.9-1.1l2.4.9 2-3.4-2-1.6.1-1.1Z"
            />
          </svg>
        </button>
      </header>

      <main>
        <section class="controls" aria-label="Message settings">
          <Segmented label="Who's it for" options={REGISTERS} value={settings.register} onChange={(register) => patch({ register })} />
          <Segmented label="Writing to" options={GENDER_OPTIONS} value={settings.theirGender} onChange={(theirGender) => patch({ theirGender })} />
          {settings.myGender === 'unset' && (
            <button class="link-btn hint" onClick={() => setSettingsOpen(true)}>
              Set your own gender in Settings, so words about you agree with you
            </button>
          )}
          <Segmented
            label="How much polish"
            options={[
              { value: 'light', label: 'Light touch' },
              { value: 'natural', label: 'Natural local' },
            ]}
            value={settings.polish}
            onChange={(polish) => patch({ polish })}
          />
          <label class="toggle">
            <input type="checkbox" checked={settings.keepImperfections} onChange={(e) => patch({ keepImperfections: e.currentTarget.checked })} />
            <span>Keep charming imperfections</span>
          </label>
        </section>

        {showContext ? (
          <label class="field">
            <span class="field-label">
              Their message <small>(context only, not changed)</small>
            </span>
            <textarea
              rows={3}
              value={draft.context}
              onInput={(e) => setDraft((d) => ({ ...d, context: e.currentTarget.value }))}
              placeholder="Paste what they said, so the reply fits"
            />
          </label>
        ) : (
          <button class="link-btn" onClick={() => setShowContext(true)}>
            + Add the message you're replying to
          </button>
        )}

        <label class="field">
          <span class="field-label">Your draft</span>
          <textarea
            class="draft"
            rows={6}
            value={draft.text}
            onInput={(e) => setDraft((d) => ({ ...d, text: e.currentTarget.value }))}
            onKeyDown={onKeyDown}
            placeholder="Write it how it comes out. Mix in English when you get stuck, e.g. « j'ai trop mangé, I'm basically a croissant now »"
            autoCapitalize="sentences"
            spellcheck={false}
            lang="mul"
          />
        </label>

        <div class="actions">
          <button class="btn primary big" onClick={run} disabled={!busy && !draft.text.trim()}>
            {busy ? 'Stop' : 'Polish'}
          </button>
          {(draft.text || draft.context || result) && !busy && (
            <button class="btn ghost" onClick={clearAll}>
              Clear
            </button>
          )}
        </div>
        {busy && <p class="status" aria-live="polite">Polishing with {settings.model.split('/').pop()}...</p>}
        {error && (
          <div class="error-box" role="alert">
            <p class="error">{error}</p>
            {errorDebug && (
              <>
                <button
                  class="btn small ghost"
                  onClick={() =>
                    navigator.clipboard.writeText(errorDebug).then(
                      () => setDebugCopied(true),
                      () => setDebugCopied(false),
                    )
                  }
                >
                  {debugCopied ? 'Copied ✓' : 'Copy error details'}
                </button>
                <small>Has no API key, but can include the start of the reply, so check it before you share.</small>
              </>
            )}
          </div>
        )}

        {result && (
          <div ref={resultRef}>
            <ResultCard
              draft={result.draft}
              data={result.data}
              onUseAsDraft={() => {
                setDraft((d) => ({ ...d, text: result.data.polished }));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </main>

      <footer class="foot">
        Your key and messages stay on this device and go only to OpenRouter. No accounts, no tracking.
      </footer>

      {settingsOpen && <SettingsSheet settings={settings} onChange={patch} onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
