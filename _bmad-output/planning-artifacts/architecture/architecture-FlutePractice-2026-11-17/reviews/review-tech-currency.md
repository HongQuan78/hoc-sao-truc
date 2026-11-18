---
review: tech-currency
target: ../ARCHITECTURE-SPINE.md
date: 2026-11-17
method: live npm registry queries (`npm view`), `npm pack` + inspection (nothing executed) of create-vite@9.3.4, tone@15.1.22, opensheetmusicdisplay@2.3.1 and oxlint@1.94.0, Chromium source (media/base/media_switches.cc)
local toolchain: node v24.15.0, npm 12.2.2
---

# Tech-Currency Review: FlutePractice Architecture Spine

## Verdict

Every version number in the Stack table matches the npm `latest` tag today, and the peer dependencies of the core build chain line up (Vite 8 / plugin-react 6.3 / vite-plugin-pwa 2.0 / Vitest 5). The memlog's registry check was real, but it only looked at version numbers. It did not check how the pieces fit together. The real risk is TypeScript 7.0 (the native Go compiler). It has no classic JS compiler API, and typescript-eslint does not accept it. The spine leaves lint "choose freely", which leaves an easy way to break the AD-1 boundary rule. Two smaller gaps: the Node engine floor that Vitest 5 needs isn't stated, and the Playwright mic setup is incomplete.

## Version verification (registry, 2026-11-17)

| Package | Spine | npm `latest` | Published | Status |
| --- | --- | --- | --- | --- |
| create-vite | 9.3.4 | 9.3.4 | 2026-11-05 | OK |
| react / react-dom | 19.3.1 | 19.3.1 | 2026-10-14 | OK |
| vite | 8.3.8 | 8.3.8 | 2026-11-11 | OK (engines node ^20.19 \|\| >=22.12) |
| @vitejs/plugin-react | 6.3.0 | 6.3.0 | 2026-11-09 | OK (peer vite ^8.0.0) |
| typescript | 7.0.2 | 7.0.2 | 2026-07-08 | Current, but see F-1 (7.1.0-beta exists) |
| zustand | 5.1.0 | 5.1.0 | 2026-11-06 | OK (peer react >=18) |
| dexie | 4.4.7 | 4.4.7 | 2026-10-19 | OK |
| opensheetmusicdisplay | 2.3.1 | 2.3.1 | 2026-11-12 | OK, no React peer (framework-agnostic) |
| tone | 15.1.22 | 15.1.22 | 2025-04-27 | OK but old; `next` tag = 15.5.72 (2026-11-14), see F-6 |
| @tonejs/midi | 2.0.28 | 2.0.28 | 2022-02-04 | Stale, see F-5 |
| pitchy | 4.1.0 | 4.1.0 | 2024-01-04 | Stale but tiny (dep: fft.js), optional |
| vite-plugin-pwa | 2.0.0 | 2.0.0 | 2026-10-03 | OK (peer vite ^3..^8, workbox 7.4.1) |
| vitest | 5.1.0 | 5.1.0 | 2026-11-02 | OK (peer vite ^6.4/^7/^8), engines node ^22.12, see F-3 |
| @playwright/test | 1.65.1 | 1.65.1 | 2026-11-13 | OK |

Note: the memlog says @tonejs/midi has been "stale since 2022". The last publish was 2022-02-04 (the registry's `modified` timestamp says 2022-04-07). The year is right.

## create-vite@9.3.4 `template-react-ts`: live defaults

Inspected the packed tarball (extracted, not executed):

- `package.json` deps are `react ^19.3.1` and `react-dom ^19.3.1`. devDeps are `@types/node ^24.19.2`, `@types/react ^19.3.0`, `@types/react-dom ^19.3.0`, `@vitejs/plugin-react ^6.1.2`, **`oxlint ^1.90.0`**, **`typescript ~7.0.2`** and `vite ^8.3.6`.
- Scripts: `build: "tsc -b && vite build"`, **`lint: "oxlint"`**.
- **No ESLint.** The template ships `_oxlintrc.json` with the react, typescript and oxc plugins, plus `rules-of-hooks` and `only-export-components`.
- tsconfig: project references (app + node), `moduleResolution: bundler`, `verbatimModuleSyntax`, `erasableSyntaxOnly: true`, `noEmit`. The node config uses `module: nodenext` and `types: ["node"]`.
- `vite.config.ts` is just `plugins: [react()]`.

So the template's TypeScript 7.0 choice matches the spine. `tsc -b` works because TS 7.0.2 ships a native `tsc` binary with per-platform optional packages, including win32-x64.

## Findings

### HIGH

**F-1. TypeScript 7.0 breaks typescript-eslint and any tool that uses the TS compiler API. The spine leaves this open.**
- Evidence: `typescript@7.0.2` exports only `.` → `./lib/version.cjs`, plus `./unstable/*` (ast, api sync/async). The classic `ts.createProgram` JS API is gone. `typescript-eslint@8.73.0` (latest, and canary too) has peer `typescript: ">=4.8.4 <6.1.0"`.
- Impact: the spine's Deferred section says "Router, i18n and lint libraries: choose freely in story 1". If story 1 reaches for the familiar ESLint + typescript-eslint + eslint-plugin-boundaries setup to enforce AD-1, the install hits a peer conflict, or typed rules fail at runtime. The same goes for ts-morph, vite-plugin-dts, vite-plugin-checker, typedoc and any codegen that imports `typescript`. A build agent working from training data will very likely pick ESLint.
- Suggested fix: add a row to the Stack table, `oxlint | 1.94.0 (template default)`. Then say in AD-1 or Consistency Conventions that import boundaries are enforced with oxlint `no-restricted-imports` via per-directory `overrides`, plus `import/no-cycle`. Both rules exist in oxlint 1.94.0's configuration schema, and so does `jsPlugins` for ESLint-plugin fallbacks. Also add one line: "No tooling that depends on the TypeScript JS API; if one is unavoidable, add `typescript@6.0.3` as a side-by-side devDependency for that tool only."

### MEDIUM

**F-2. The Tone.js shared-context binding works, but the spine doesn't say when it must be set up or what it must avoid.**
- Evidence (tone@15.1.22 source): `setContext(ctx)` wraps a native `AudioContext` in `new Context(ctx)`. `createAudioWorkletNode` picks the native `window.AudioWorkletNode` when the context is a native `BaseAudioContext`, so mixing native mic/worklet nodes with Tone nodes is OK. But `getContext()` lazily creates its own context on first use. Any Tone call before `setContext`, including module-level `new Tone.Synth()` or `Tone.start()`, creates a second AudioContext and breaks AD-2 without any error. The default `lookAhead` is 0.1 s.
- A further AD-7 risk: `Tone.Transport` / `Tone.getTransport()` is a second beats→seconds clock. Using it for scheduling would conflict with "app/transport alone converts beats".
- Suggested fix: in AD-2, add "`audioEngine` calls `Tone.setContext(ctx)` immediately after creating the context and before any Tone import side-effect or node construction; no Tone object is created at module scope." In AD-7, add "Tone.Transport is not used; playback schedules with explicit AudioContext times from app/transport." Also record Tone's `lookAhead` as a known constant, or set it to match the latency model.

**F-3. Node engine floor not stated. Vitest 5 needs Node ≥22.12.**
- Evidence: `vitest@5.1.0` engines are `^22.12.0 || ^24.0.0 || >=26.0.0`. Vite 8, plugin-react 6 and create-vite 9 accept `^20.19.0`, so Node 20 scaffolds and builds fine, then the tests fail. Vitest's peer `@types/node` is `^22 || >=24`, and the template ships `@types/node ^24`.
- Local machine has Node v24.15.0 (OK). CI and other agents are not pinned.
- Suggested fix: add `Node.js | 24 LTS (>=22.12 required by Vitest 5)` to the Stack table. Pin it with `engines` + `.nvmrc` in story 1.

**F-4. The Playwright fake-audio recipe is valid but incomplete.**
- Evidence: Chromium `media_switches.cc` still defines `--use-fake-device-for-media-stream` and `--use-file-for-fake-audio-capture` (".wav file as the microphone", `<path>%noloop` to play once). That flag must be paired with the fake-device flag, which the spine does. Chromium's own comment warns that audio processing must be disabled or the file plays back distorted. AD-2's EC/NS/AGC=false matches this, so that part is good.
- Gaps: (a) the mic permission isn't granted. Without `context.grantPermissions(['microphone'])` (or `permissions: ['microphone']` in config), getUserMedia hangs or rejects. (b) By default the WAV loops, which skews the "missed" and end-of-song assertions. Use `%noloop` where needed. (c) Use an absolute fixture path. (d) The tests need Chromium (not chromium-headless-shell quirks) with `launchOptions.args`. Firefox and WebKit ignore these flags.
- Suggested fix: extend the Testing row to "Chromium project with `launchOptions.args` = both flags (absolute WAV path, `%noloop` for one-shot fixtures) and `permissions: ['microphone']`."

### LOW

**F-5. @tonejs/midi is unmaintained (last publish 2022-02-04).**
- Deps are `midi-file ^1.2.2` (last 1.2.4, 2023) and `array-flatten`. It ships ESM (`module: dist/Midi.js`) plus types, so Vite 8/Rolldown should bundle it without trouble. Functional risk is low because MIDI parsing is a stable format and CAP-4 is "experimental". Security risk is low because it is parse-only and runs on local files. The real risk is that bugs never get fixed upstream.
- Suggested fix: keep it, but wrap it behind `adapters/score/midi-to-musicxml` (already done by AD-5) and add a fixture test corpus. Name `midi-file` (lower-level, slightly fresher) as the fallback in Deferred.

**F-6. Tone.js `latest` is 19 months old while `next` is active.**
- `latest` = 15.1.22 (2025-04-27). `next` = 15.5.72, with dozens of publishes in Oct–Nov 2026. Staying on `latest` is the right call for stability. But a dev agent could "upgrade" to 15.5.x and get different behaviour.
- Suggested fix: note "pin exact `tone@15.1.22`; evaluate 15.5.x only deliberately".

**F-7. OSMD bundle size vs PWA precache limit.**
- `opensheetmusicdisplay.min.js` is 1.47 MB (a single UMD bundle that includes VexFlow 1.2.93). Workbox's default `maximumFileSizeToCacheInBytes` is 2 MiB. If OSMD ends up in the same chunk as the app, that chunk can go over the limit. Workbox then skips it, which breaks offline (CAP-14 / AD-10) without any error.
- OSMD + React 19: there is no peer dependency and it is DOM-imperative. The wrapper must handle StrictMode double-mount (dispose or clear the container in the effect cleanup).
- Suggested fix: lazy-load the song feature, so OSMD gets its own chunk. Set `workbox.maximumFileSizeToCacheInBytes` explicitly, and add a build check that every emitted JS chunk is in the precache manifest.

**F-8. Exact versions in the spine vs caret ranges in the template.**
- The template declares `@vitejs/plugin-react ^6.1.2` and `vite ^8.3.6`, which resolve to the spine's versions today but will drift. The spine doesn't say whether its table means "exact pin" or "minimum".
- Suggested fix: add one line under Stack: "Versions are the verified baseline; commit the lockfile; upgrades are deliberate."

**F-9. pitchy 4.1.0 (2024-01) is optional and stale but fine.** It is pure ESM with a single dependency (`fft.js`). No action is needed beyond the existing "only if it beats the ported McLeod" gate.

## Checked and confirmed (no action)

- vite 8.3.8 ← @vitejs/plugin-react 6.3.0 (peer `vite ^8.0.0`): compatible. The optional peers (`@rolldown/plugin-babel`, `babel-plugin-react-compiler`) are only needed for React Compiler.
- vite-plugin-pwa 2.0.0 (peer includes `vite ^8.0.0`, workbox-build/window ^7.4.1, current 7.4.1): compatible.
- vitest 5.1.0 (peer `vite ^8.0.0`): compatible. Vitest does not depend on the TS API for transforms, so TS 7 is fine. `--typecheck` would shell out to the `tsc` binary.
- zustand 5.1.0 + React 19.3.1, and react-dom peer `react ^19.3.1`: compatible.
- TypeScript 7.0 + react-ts template: the template itself pins `typescript ~7.0.2` and uses `tsc -b`. Compatible by construction.
- Chromium fake-audio flags exist in current Chromium source with the documented semantics.
