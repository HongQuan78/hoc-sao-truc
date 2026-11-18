// Test-only stand-in for `virtual:pwa-register`, which exists only when the PWA
// plugin runs (it is disabled under Vitest). Tests replace it with vi.mock.
export function registerSW(): (reloadPage?: boolean) => Promise<void> {
  return async () => {};
}
