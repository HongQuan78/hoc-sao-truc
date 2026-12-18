// ESLint gate (AD-1, AD-11). Run with `npm run lint`.
import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import react from 'eslint-plugin-react';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Spine layer table (ARCHITECTURE-SPINE.md → Design Paradigm):
 *
 * | Layer    | May import                                              |
 * | core     | nothing outside core (no DOM / Web Audio / Dexie / React) |
 * | adapters | core                                                    |
 * | app      | core, adapters, content                                 |
 * | ui       | core types only                                         |
 * | features | core, app, ui — never another feature, never adapters   |
 * | content  | none (data only)                                        |
 *
 * AD-8: the storage adapters (adapters/storage, and later adapters/remote) are
 * their own element, reachable only from app/data — the one owner of the
 * database handle, the adapters and the data mode. Tests included.
 *
 * Files outside these elements (src/main.tsx, src/App.tsx — the composition
 * root — plus scripts and config) are not layer-checked.
 *
 * Server ↔ web (story 38): server/ may import src/core only, and nothing in
 * src/ may import server/ (no-restricted-imports blocks below).
 */
const elements = [
  { type: 'core', pattern: 'src/core' },
  { type: 'storage-adapters', pattern: 'src/adapters/storage' },
  { type: 'storage-adapters', pattern: 'src/adapters/remote' },
  { type: 'adapters', pattern: 'src/adapters' },
  { type: 'app-data', pattern: 'src/app/data' },
  { type: 'app', pattern: 'src/app' },
  { type: 'ui', pattern: 'src/ui' },
  { type: 'feature', pattern: 'src/features/*', capture: ['name'] },
  { type: 'content', pattern: 'src/content' },
];

const el = (type) => ({ element: { type } });

const layerPolicies = [
  { from: el('core'), allow: { to: el('core') } },
  { from: el('adapters'), allow: { to: [el('core'), el('adapters')] } },
  { from: el('storage-adapters'), allow: { to: [el('core'), el('storage-adapters')] } },
  // Only app/data reaches the storage adapters (AD-8).
  { from: el('app-data'), allow: { to: [el('core'), el('adapters'), el('storage-adapters'), el('app-data'), el('app'), el('content')] } },
  { from: el('app'), allow: { to: [el('core'), el('adapters'), el('app'), el('app-data'), el('content')] } },
  { from: el('ui'), allow: { to: el('ui') } },
  { from: el('ui'), allow: { to: el('core'), dependency: { kind: 'type' } } },
  { from: el('feature'), allow: { to: [el('core'), el('app'), el('app-data'), el('ui')] } },
  {
    from: el('feature'),
    allow: {
      to: { element: { type: 'feature', captured: { name: '{{ from.element.captured.name }}' } } },
    },
  },
  // Third-party packages are allowed everywhere except core (checked below).
  {
    from: [el('adapters'), el('storage-adapters'), el('app-data'), el('app'), el('ui'), el('feature')],
    allow: { to: { module: { origin: 'external' } } },
  },
];

/** Browser/framework packages that must never reach the pure core (AD-1). */
const coreForbiddenPackages = [
  'react',
  'react-dom',
  'react/*',
  'react-dom/*',
  'dexie',
  'tone',
  '@tonejs/*',
  'opensheetmusicdisplay',
  'zustand',
  'zustand/*',
  'wouter',
  'wouter/*',
  'workbox-*',
  'virtual:*',
];

/** Web Audio entry points owned by app/audio-engine (AD-2). */
const audioGlobals = [
  'AudioContext',
  'webkitAudioContext',
  'OfflineAudioContext',
  'AudioWorkletNode',
  'MediaStreamAudioSourceNode',
  'MediaRecorder',
];
/** No file under src/ reaches into the server workspace. */
const SERVER_IMPORT_BAN = {
  // Relative specifiers that climb into the workspace only; package subpaths such as react-dom/server stay allowed.
  regex: '^(\\.\\./)+server(/|$)',
  message: 'The web app never imports server/; share types and paths through src/core (e.g. core/api).',
};

/** The server shares the pure core only: nothing else under src/ (App, main, test-fixtures included), and no browser packages. */
const serverForbiddenImports = [
  {
    // Anything under the web tree's src/ (climbing out of server/) except src/core.
    regex: '^(\\.\\./)+src(/(?!core(/|$)).*)?$',
    message: 'server/ may import only src/core from the web app.',
  },
  {
    group: coreForbiddenPackages,
    message: 'server/ must not import browser or React packages.',
  },
];

const AUDIO_NAMES = `/^(${[...audioGlobals, 'mediaDevices', 'getUserMedia', 'webkitGetUserMedia'].join('|')})$/`;
const AUDIO_OWNER_MESSAGE =
  'Only app/audio-engine and adapters/audio may touch the AudioContext or the mic; use engine.pitch.subscribe (AD-2).';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dev-dist',
      'coverage',
      'node_modules',
      '_bmad',
      '_bmad-output',
      '.claude',
      'server/dist',
      'server/drizzle',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
      'import/resolver': { node: { extensions: ['.ts', '.tsx', '.js', '.json'] } },
    },
    rules: {
      'boundaries/dependencies': ['error', { default: 'disallow', policies: layerPolicies }],
    },
  },
  {
    // AD-2: only app/audio-engine and adapters/audio touch the AudioContext or the mic.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/app/audio-engine/**', 'src/adapters/audio/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...audioGlobals.map((name) => ({ name, message: AUDIO_OWNER_MESSAGE })),
      ],
      // window.AudioContext, navigator.mediaDevices, x['getUserMedia'], const { mediaDevices } = navigator …
      'no-restricted-syntax': [
        'error',
        ...[
          `MemberExpression[property.name=${AUDIO_NAMES}]`,
          `MemberExpression[property.value=${AUDIO_NAMES}]`,
          `ObjectPattern > Property[key.name=${AUDIO_NAMES}]`,
        ].map((selector) => ({ selector, message: AUDIO_OWNER_MESSAGE })),
      ],
    },
  },
  {
    // CAP-4: @tonejs/midi (unmaintained) is isolated behind one adapter. Core files get the
    // same ban through coreForbiddenPackages, since their block below replaces this rule.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/adapters/score/midi-to-musicxml.ts', 'src/test-fixtures/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tonejs/midi',
              message: 'Only adapters/score/midi-to-musicxml.ts may import @tonejs/midi; use decodeMidi (CAP-4).',
            },
          ],
          patterns: [SERVER_IMPORT_BAN],
        },
      ],
    },
  },
  {
    // The files the CAP-4 block skips still may not import server/.
    files: ['src/adapters/score/midi-to-musicxml.ts', 'src/test-fixtures/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [SERVER_IMPORT_BAN] }],
    },
  },
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: coreForbiddenPackages,
              message: 'core/ is pure TypeScript: no DOM, Web Audio, Dexie, OSMD, Tone.js or React (AD-1).',
            },
            SERVER_IMPORT_BAN,
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'core/ must not touch the DOM (AD-1).' },
        { name: 'document', message: 'core/ must not touch the DOM (AD-1).' },
        { name: 'navigator', message: 'core/ must not touch browser APIs (AD-1).' },
        ...audioGlobals.map((name) => ({ name, message: 'core/ must not touch Web Audio (AD-1).' })),
        { name: 'indexedDB', message: 'core/ must not touch storage (AD-1).' },
      ],
    },
  },
  {
    // Story 38: the server workspace imports only src/core from the web tree.
    files: ['server/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: serverForbiddenImports }],
    },
  },
  {
    // AD-11: every user-facing string goes through t().
    files: ['src/features/**/*.tsx', 'src/ui/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { react },
    settings: { react: { version: '19.3' } },
    rules: {
      'react/jsx-no-literals': ['error', { noStrings: true, ignoreProps: true }],
    },
  },
);
