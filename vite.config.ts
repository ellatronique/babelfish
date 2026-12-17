import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';

/** What this build is: shown on the About screen and published as version.json for update checks. */
function buildInfo() {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  let commit = process.env.GITHUB_SHA ?? '';
  if (!commit) {
    try {
      commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      commit = 'local';
    }
  }
  return { version: pkg.version as string, commit: commit.slice(0, 7), builtAt: new Date().toISOString() };
}
const BUILD = buildInfo();

/**
 * Tiny hand-rolled service worker build step (no Workbox).
 * Reads sw.template.js, injects the list of built files + a version hash,
 * and emits dist/sw.js. Every deploy gets a new cache name, old caches are purged.
 */
function serviceWorker(): Plugin {
  return {
    name: 'babelfish-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
      const precache = ['./', ...files, ...publicFiles].map((f) => (f === './' ? f : `./${f}`));
      const version = createHash('sha256')
        .update(files.sort().join('|') + BUILD.commit + BUILD.builtAt)
        .digest('hex')
        .slice(0, 10);
      const source = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      // Fetched by the About screen (never cached) to see whether a newer build is live.
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(BUILD) });
    },
  };
}

/**
 * Content Security Policy, added to production builds only (it would block Vite's dev HMR socket).
 * The app may talk to OpenRouter and nothing else: no fonts, analytics or CDNs can sneak in.
 */
const CSP = [
  "default-src 'self'",
  "connect-src 'self' https://openrouter.ai",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'babelfish-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig({
  // Relative base so the same build works on GitHub Pages (/repo/), Cloudflare Pages (/) or a subfolder.
  base: './',
  plugins: [csp(), serviceWorker()],
  define: {
    __APP_VERSION__: JSON.stringify(BUILD.version),
    __APP_COMMIT__: JSON.stringify(BUILD.commit),
    __APP_BUILT_AT__: JSON.stringify(BUILD.builtAt),
  },
  build: { target: 'es2022', sourcemap: false },
});
