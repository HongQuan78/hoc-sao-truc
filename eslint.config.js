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
 * Files outside these elements (src/main.tsx, src/App.tsx — the composition
 * root — plus scripts and config) are not layer-checked.
 */
const elements = [
  { type: 'core', pattern: 'src/core' },
  { type: 'adapters', pattern: 'src/adapters' },
  { type: 'app', pattern: 'src/app' },
  { type: 'ui', pattern: 'src/ui' },
  { type: 'feature', pattern: 'src/features/*', capture: ['name'] },
  { type: 'content', pattern: 'src/content' },
];

const el = (type) => ({ element: { type } });

const layerPolicies = [
  { from: el('core'), allow: { to: el('core') } },
  { from: el('adapters'), allow: { to: [el('core'), el('adapters')] } },
  { from: el('app'), allow: { to: [el('core'), el('adapters'), el('app'), el('content')] } },
  { from: el('ui'), allow: { to: el('ui') } },
  { from: el('ui'), allow: { to: el('core'), dependency: { kind: 'type' } } },
  { from: el('feature'), allow: { to: [el('core'), el('app'), el('ui')] } },
  {
    from: el('feature'),
    allow: {
      to: { element: { type: 'feature', captured: { name: '{{ from.element.captured.name }}' } } },
    },
  },
  // Third-party packages are allowed everywhere except core (checked below).
  { from: [el('adapters'), el('app'), el('ui'), el('feature')], allow: { to: { module: { origin: 'external' } } } },
];

/** Browser/framework packages that must never reach the pure core (AD-1). */
const coreForbiddenPackages = [
  'react',
  'react-dom',
  'react/*',
  'react-dom/*',
  'dexie',
  'tone',
  'opensheetmusicdisplay',
  'zustand',
  'zustand/*',
  'wouter',
  'wouter/*',
  'workbox-*',
  'virtual:*',
];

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
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'core/ must not touch the DOM (AD-1).' },
        { name: 'document', message: 'core/ must not touch the DOM (AD-1).' },
        { name: 'navigator', message: 'core/ must not touch browser APIs (AD-1).' },
        { name: 'AudioContext', message: 'core/ must not touch Web Audio (AD-1).' },
        { name: 'indexedDB', message: 'core/ must not touch storage (AD-1).' },
      ],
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
