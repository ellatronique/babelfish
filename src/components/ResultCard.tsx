import { useMemo, useState } from 'preact/hooks';
import { highlightChanges } from '../lib/diff';
import type { NoteKind, PolishResult } from '../lib/prompt';

const KIND_LABEL: Record<NoteKind, string> = {
  spelling: 'Spelling',
  accent: 'Accent',
  gender: 'Gender',
  agreement: 'Agreement',
  verb: 'Verb',
  'word-order': 'Word order',
  'word-choice': 'Word choice',
  idiom: 'Idiom',
  translated: 'Translated',
  register: 'Tone',
  punctuation: 'Punctuation',
};

interface Props {
  draft: string;
  data: PolishResult;
  onUseAsDraft: () => void;
}

export function ResultCard({ draft, data, onUseAsDraft }: Props) {
  const [copied, setCopied] = useState(false);
  const [showChanges, setShowChanges] = useState(true);
  const segments = useMemo(() => highlightChanges(draft, data.polished), [draft, data.polished]);
  const unchanged = draft.trim() === data.polished.trim();

  async function copy() {
    try {
      await navigator.clipboard.writeText(data.polished);
    } catch {
      // Older iOS / insecure context fallback.
      const ta = document.createElement('textarea');
      ta.value = data.polished;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    navigator.vibrate?.(15);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section class="result" aria-label="Polished message">
      <div class="polished">
        {showChanges ? segments.map((s, i) => (s.changed ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>)) : data.polished}
      </div>

      <div class="actions">
        <button class={copied ? 'btn primary big done' : 'btn primary big'} onClick={copy}>
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
        {!unchanged && (
          <button class="btn ghost" onClick={() => setShowChanges((v) => !v)} aria-pressed={showChanges}>
            {showChanges ? 'Hide highlights' : 'Show highlights'}
          </button>
        )}
        <button class="btn ghost" onClick={onUseAsDraft}>
          Edit this
        </button>
      </div>

      {unchanged && <p class="voice">Nothing to fix. Send it as it is.</p>}
      {data.voice && <p class="voice">{data.voice}</p>}
      {data.heads_up && (
        <p class="heads-up">
          <strong>Heads up:</strong> {data.heads_up}
        </p>
      )}

      {data.notes.length > 0 && (
        <ol class="notes" aria-label="What changed and why">
          {data.notes.map((n, i) => (
            <li key={i} class={`note kind-${n.kind}`}>
              <span class="chip">{KIND_LABEL[n.kind]}</span>
              <div class="swap">
                {n.from && <span class="from">{n.from}</span>}
                {n.from && n.to && <span class="arrow" aria-label="becomes">→</span>}
                {n.to && <span class="to">{n.to}</span>}
              </div>
              {n.why && <p class="why">{n.why}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
