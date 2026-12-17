import { useEffect, useRef, useState } from 'preact/hooks';
import { listModels, type ModelInfo } from '../lib/openrouter';
import { About } from './About';
import { forgetEverything, GENDER_OPTIONS, SUGGESTED_MODELS, VOICE_PRESETS, type Settings } from '../lib/settings';
import { Segmented } from './Segmented';

interface Props {
  settings: Settings;
  onChange: (p: Partial<Settings>) => void;
  onClose: () => void;
}

export function SettingsSheet({ settings, onChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const [modelsError, setModelsError] = useState('');

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function loadModels() {
    setModelsError('');
    listModels()
      .then(setModels)
      .catch(() => setModelsError("Couldn't load the model list. You can still type a model ID."));
  }

  const suggestedIds = new Set(SUGGESTED_MODELS.map((m) => m.id));
  const others = (models ?? []).filter((m) => !suggestedIds.has(m.id) && (!freeOnly || m.free));
  const isCustom = !suggestedIds.has(settings.model) && !(models ?? []).some((m) => m.id === settings.model);

  return (
    <dialog ref={ref} class="sheet" onClose={onClose} onCancel={onClose}>
      <div class="sheet-head">
        <h2>Settings</h2>
        <button class="btn small" onClick={() => ref.current?.close()}>
          Done
        </button>
      </div>

      <label class="field">
        <span class="field-label">OpenRouter API key</span>
        <div class="key-row">
          <input
            // Cast: Preact's input typings split on 'type', and a toggling union doesn't fit either branch.
            type={(showKey ? 'text' : 'password') as 'text'}
            value={settings.apiKey}
            onInput={(e) => onChange({ apiKey: e.currentTarget.value.trim() })}
            placeholder="sk-or-v1-..."
            autoComplete="off"
            autoCapitalize="off"
            spellcheck={false}
          />
          <button class="btn small ghost" onClick={() => setShowKey((v) => !v)}>
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
        <small>
          Stored only in this browser. Get one at{' '}
          <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">
            openrouter.ai/keys
          </a>
          . Tip: set a monthly credit limit on the key.
        </small>
      </label>

      <label class="field">
        <span class="field-label">Model</span>
        <select value={settings.model} onChange={(e) => onChange({ model: e.currentTarget.value })}>
          <optgroup label="Suggested">
            {SUGGESTED_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </optgroup>
          {others.length > 0 && (
            <optgroup label={freeOnly ? 'All free models' : 'All models'}>
              {others.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.free ? ' (free)' : ''}
                </option>
              ))}
            </optgroup>
          )}
          {isCustom && <option value={settings.model}>{settings.model}</option>}
        </select>
        <div class="row">
          {!models && (
            <button class="link-btn" onClick={loadModels}>
              Load all OpenRouter models
            </button>
          )}
          {models && (
            <label class="toggle small">
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.currentTarget.checked)} />
              <span>Free only</span>
            </label>
          )}
        </div>
        {modelsError && <small class="error">{modelsError}</small>}
        <input
          class="mono"
          value={settings.model}
          onChange={(e) => onChange({ model: e.currentTarget.value.trim() || settings.model })}
          aria-label="Model ID"
          autoCapitalize="off"
          spellcheck={false}
        />
      </label>

      <label class="field">
        <span class="field-label">I'm writing in</span>
        <input value={settings.targetLanguage} onInput={(e) => onChange({ targetLanguage: e.currentTarget.value })} />
      </label>

      <label class="field">
        <span class="field-label">My own voice is</span>
        <input value={settings.nativeLanguage} onInput={(e) => onChange({ nativeLanguage: e.currentTarget.value })} />
        <small>Your native language and dialect. Notes are written in this too.</small>
      </label>

      <div class="field">
        <Segmented label="I am" options={GENDER_OPTIONS} value={settings.myGender} onChange={(myGender) => onChange({ myGender })} />
        <small>So words about you agree with you (contente / content). Stored on this device and sent only with your messages.</small>
      </div>

      <div class="field">
        <span class="field-label">How I sound</span>
        <div class="chips">
          {VOICE_PRESETS.map((p) => (
            <button key={p.label} class={settings.voice === p.text ? 'chip-btn on' : 'chip-btn'} onClick={() => onChange({ voice: p.text })}>
              {p.label}
            </button>
          ))}
        </div>
        <textarea rows={3} value={settings.voice} onInput={(e) => onChange({ voice: e.currentTarget.value })} aria-label="Voice description" />
        <small>Describe yourself like you would to a mate. Pet phrases, what you never say, how much you swear.</small>
      </div>

      <label class="toggle">
        <input type="checkbox" checked={settings.largeText} onChange={(e) => onChange({ largeText: e.currentTarget.checked })} />
        <span>Extra large text</span>
      </label>

      <About />

      <button
        class="btn danger"
        onClick={() => {
          if (confirm('Delete your API key, settings and draft from this device?')) {
            forgetEverything();
            location.reload();
          }
        }}
      >
        Forget everything on this device
      </button>
    </dialog>
  );
}
