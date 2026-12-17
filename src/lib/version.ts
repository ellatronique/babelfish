export interface BuildInfo {
  version: string;
  commit: string;
  builtAt: string;
}

export const RUNNING: BuildInfo = { version: __APP_VERSION__, commit: __APP_COMMIT__, builtAt: __APP_BUILT_AT__ };

export const REPO_URL = 'https://github.com/ellatronique/babelfish';

/** Asks the server which build is live. Same-origin, no personal data, bypasses every cache. */
export async function fetchLatest(): Promise<BuildInfo> {
  const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** Asks the service worker to check for a new version (no-op in dev or unsupported browsers). */
export async function checkForUpdate() {
  const reg = await navigator.serviceWorker?.getRegistration();
  await reg?.update();
  return reg;
}

/** Switches to the newest build: activates a waiting service worker, or just reloads. */
export async function applyUpdate() {
  const reg = await checkForUpdate().catch(() => undefined);
  if (reg?.waiting) {
    reg.waiting.postMessage('skip-waiting'); // controllerchange in main.tsx reloads the page
    return;
  }
  location.reload();
}

export function formatBuilt(iso: string): string {
  const d = new Date(iso);
  return isNaN(+d) ? iso : d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
