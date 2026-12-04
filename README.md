# FlutePractice

A free, browser-only practice room for self-taught sáo trúc (Vietnamese bamboo flute) learners. It is an offline-capable PWA: no account, no server, and no traffic to any other origin.

The architecture lives in `_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md`, and the visual tokens in the UX `DESIGN.md` next to it.

## Requirements

- Node.js 24 (see `.nvmrc`; `nvm use` picks it up)
- npm 11 or newer (ships with Node 24)

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on all interfaces over HTTPS (`vite --host` + `@vitejs/plugin-basic-ssl`). |
| `npm run build` | Production build into `dist/`, including the service worker and manifest. |
| `npm run preview` | Serves `dist/` locally to try the PWA (install, offline reload, update banner). |
| `npm run typecheck` | `tsc -b` |
| `npm run lint` | ESLint, including layer boundaries (`eslint-plugin-boundaries`) and `react/jsx-no-literals`. |
| `npm test` | Vitest. |
| `npm run tokens` | Regenerates `src/ui/tokens.css` from the DESIGN.md frontmatter. A test fails if it is out of sync. |
| `npm run icons` | Regenerates the PWA icons in `public/icons/`. |
| `npm run check` | The CI gate: `tsc -b && eslint . && vitest run && vite build && node scripts/check-bundle.mjs`. |

`scripts/check-bundle.mjs` fails the build if the initial JS is over 250 KB gzip, if the precache is over 15 MB, or if any built file references another origin.

## Local development

```sh
nvm use
npm ci
npm run dev
```

Open the `https://localhost:5173/` URL that Vite prints. The certificate is self-signed, so the browser shows a warning the first time; accept it for this local URL.

### Testing on a phone or tablet over the LAN

The microphone needs a secure context, so the dev server is HTTPS on purpose.

1. Connect the phone or tablet to the same Wi-Fi as the computer.
2. Run `npm run dev` and use the `Network:` URL it prints, for example `https://192.168.1.20:5173/`.
3. Accept the self-signed certificate warning on the device (Safari: "Show Details → visit this website"; Chrome: "Advanced → Proceed").
4. If the device cannot connect, allow Node.js through the computer's firewall for private networks.

### Trying the offline PWA

```sh
npm run build
npm run preview
```

Open the preview URL, wait for the service worker to install (DevTools → Application → Service workers), then tick **Offline** in DevTools and reload: the shell and every route still load. After a new build, a waiting worker shows the "Đã có phiên bản mới" banner, and the page reloads only when you tap **Tải lại**.

`e2e/success-signal.spec.ts` checks the whole success signal automatically (setup → Chờ → Results → drill, then offline), on desktop Chrome and an emulated Android phone. The real-device check is the manual [success-signal checklist](docs/success-signal-checklist.md), run on the Cloudflare Pages preview URL (see below): Chrome won't register the service worker over the self-signed dev certificate.

## Project layout

```text
src/
  core/        pure TypeScript: schemas, errors, Result (no DOM, React or Dexie)
  adapters/    browser APIs behind ports (storage/db.ts: Dexie "flutepractice" v1)
  app/         router, i18n, stores, pwa, error boundary, storage boot
  ui/          Gió Trúc tokens (generated), base styles, AppShell, NavRail, BottomBar
  features/    one folder per screen (placeholders in story 1)
  content/     data files: i18n/{vi,en}.json
  App.tsx, main.tsx   composition root, which joins app/, ui/ and features/
```

The spine's layer table is enforced by `npm run lint`. For example, a feature may not import `adapters/` or another feature.

## Hosting: Cloudflare Pages + GitHub (one-time manual setup)

CI runs on GitHub Actions (`.github/workflows/ci.yml`) on every push. Cloudflare Pages builds production from `main` and a preview deployment for every other branch. Both steps below need a human with account access.

1. **Create the GitHub repository** and push this repo:
   ```sh
   git remote add origin https://github.com/HongQuan78/hoc-sao-truc.git
   git push -u origin main
   ```
2. **Connect Cloudflare Pages:** in the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**. Authorize the Cloudflare GitHub app for this repository and select it.
3. **Build settings:**
   - Framework preset: *None* (or *Vite*)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Production branch: `main`
   - Node version: read from `.nvmrc` (24). If the build image ignores it, add the environment variable `NODE_VERSION=24`.
4. **Preview deployments:** under **Settings → Builds & deployments**, keep preview deployments enabled for *All non-production branches*. Every branch then gets its own HTTPS URL, such as `<branch>.<project>.pages.dev`. Run the manual [success-signal checklist](docs/success-signal-checklist.md) on that URL, on desktop Chrome and on an Android phone with Chrome (install and offline included).
5. **Optional:** in GitHub branch protection for `main`, require the `CI / check` status.

`public/_headers` is copied into `dist/` and applied by Cloudflare Pages. It serves `/index.html`, `/sw.js` and the manifest with `no-cache`, serves `/assets/*` as `immutable`, and sets a same-origin-only Content-Security-Policy.

## Credits

The flute playback samples in `public/samples/flute/` come from the [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html) (concert flute, non-vibrato, mf; Lawrence Fritts, University of Iowa Electronic Music Studios), which are free to use without restrictions. `scripts/prep-flute-samples.mjs` rebuilds them (dev-time only: `node scripts/prep-flute-samples.mjs`); see `public/samples/flute/LICENSE.txt`.

## Privacy

There is no analytics, telemetry, CDN or third-party script. Fonts (Be Vietnam Pro) are self-hosted and precached. "Copy diagnostics" on the error screen only copies to your clipboard; nothing is sent anywhere.
