# Babelfish

Write in your second language and still sound like you.

Type a messy draft, mixing in your own language wherever you get stuck. Babelfish returns the message corrected and natural in the target language, keeping your jokes and your tone, plus short notes on what changed and why.

It's a static PWA. No backend, no accounts, no telemetry. You bring your own [OpenRouter](https://openrouter.ai) key, which is stored in your browser's localStorage. Your messages go straight from your device to OpenRouter and nowhere else.

## Run it

```sh
npm install
npm run dev        # http://localhost:5173, also on your LAN for phone testing
npm run build      # static site in dist/
npm run preview    # serve the production build (service worker on)
```

Put it on your phone: deploy (below), open the URL, then **Add to Home Screen** (iOS Safari: Share menu; Android Chrome: menu). On Android you can also share text from any app into Babelfish.

## Deploy

**GitHub Pages:** push to `main`, then in repo Settings → Pages set Source to "GitHub Actions". `.github/workflows/deploy.yml` builds and publishes `dist/`.

**Cloudflare Pages:** build command `npm run build`, output directory `dist`.

The build uses relative paths, so it works at a domain root or under `/repo-name/`.

## How it works

| File | What it does |
| --- | --- |
| `src/lib/prompt.ts` | System prompt, JSON schema, per-request message builder |
| `src/lib/openrouter.ts` | Direct browser call to OpenRouter. Tries strict `json_schema`, falls back to `json_object` then plain text for models that refuse it. Validates and coerces whatever comes back |
| `src/lib/diff.ts` | Word-level diff run on-device to highlight changed words, so highlights never depend on the model's counting |
| `src/lib/settings.ts` | localStorage settings, draft autosave, suggested models, voice presets |
| `sw.template.js` | Service worker. Built into `dist/sw.js` with a precache list and version hash by a small plugin in `vite.config.ts`. Only caches same-origin GETs; never touches OpenRouter traffic |
| `scripts/make-icons.mjs` | Generates the PNG icons with no image libraries |

Production builds get a Content Security Policy that only allows connections to `openrouter.ai`.

One request per polish. The model returns:

```json
{
  "polished": "the message, ready to send",
  "notes": [{ "from": "nuls", "to": "nulles", "kind": "agreement", "why": "'blague' is feminine, so 'nuls' becomes 'nulles'." }],
  "voice": "what personality was kept",
  "heads_up": "warning about a joke that may not land, or empty"
}
```

## Privacy notes

- Your key is in localStorage. Anyone with access to your unlocked browser can read it. Set a credit limit on the key at openrouter.ai/keys.
- Your current draft autosaves to localStorage so it survives the app being closed. **Clear** wipes it; **Settings → Forget everything** wipes everything.
- OpenRouter and the model provider you pick see your messages. Check their data policies, and consider turning off prompt logging in your OpenRouter privacy settings.

## Dependencies

Runtime: `preact`. Dev: `vite`, `typescript`. That's all.

## Licence

MIT
