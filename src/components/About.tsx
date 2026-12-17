import { useEffect, useState } from 'preact/hooks';
import { applyUpdate, fetchLatest, formatBuilt, REPO_URL, RUNNING, type BuildInfo } from '../lib/version';

type Status = { kind: 'checking' } | { kind: 'current' } | { kind: 'newer'; latest: BuildInfo } | { kind: 'unknown' };

/** "About" block in Settings: what's running, whether a newer build is live, and a way to update. */
export function About() {
  const [status, setStatus] = useState<Status>({ kind: 'checking' });
  const [updating, setUpdating] = useState(false);

  function check() {
    setStatus({ kind: 'checking' });
    fetchLatest()
      .then((latest) =>
        setStatus(latest.commit === RUNNING.commit && latest.builtAt === RUNNING.builtAt ? { kind: 'current' } : { kind: 'newer', latest }),
      )
      .catch(() => setStatus({ kind: 'unknown' }));
  }

  useEffect(check, []);

  return (
    <section class="about" aria-label="About this app">
      <h3>About</h3>
      <dl>
        <dt>Version</dt>
        <dd>
          {RUNNING.version} <span class="mono">({RUNNING.commit})</span>
        </dd>
        <dt>Built</dt>
        <dd>{formatBuilt(RUNNING.builtAt)}</dd>
      </dl>

      <p class={`update-status ${status.kind}`} aria-live="polite">
        {status.kind === 'checking' && 'Checking for updates...'}
        {status.kind === 'current' && "✓ You're on the latest version."}
        {status.kind === 'newer' && (
          <>
            Newer version online: {status.latest.version} <span class="mono">({status.latest.commit})</span>, built {formatBuilt(status.latest.builtAt)}
          </>
        )}
        {status.kind === 'unknown' && "Couldn't check for updates (offline?)."}
      </p>

      <div class="actions">
        {status.kind === 'newer' ? (
          <button
            class="btn primary"
            disabled={updating}
            onClick={() => {
              setUpdating(true);
              applyUpdate();
            }}
          >
            {updating ? 'Updating...' : 'Update now'}
          </button>
        ) : (
          <button class="btn ghost small" onClick={check} disabled={status.kind === 'checking'}>
            Check again
          </button>
        )}
      </div>

      <p class="small-print">
        Open source (MIT).{' '}
        <a href={REPO_URL} target="_blank" rel="noopener">
          Code and changes on GitHub
        </a>
        . No accounts, no tracking: your key and messages go from this device to OpenRouter only.
      </p>
    </section>
  );
}
