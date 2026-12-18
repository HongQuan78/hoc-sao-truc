/**
 * Story 38 (AD-24): the service worker's navigate fallback must never answer
 * `/api/…` with the app shell, so auth callbacks and mail links reach the server.
 * The global config blocks service workers; this spec allows them, waits until
 * the worker controls the page, then compares an `/api` navigation with any other.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'allow' });

/** The bits of navigator.serviceWorker the spec uses (this tsconfig has no DOM lib). */
type Nav = { navigator: { serviceWorker: { controller: unknown; ready: Promise<unknown> } } };

async function waitForController(page: Page) {
  await page.goto('/');
  // Prompt mode (AD-15): the first worker activates but does not claim the open page, so reload once it is ready.
  await page.evaluate(async () => {
    await (globalThis as unknown as Nav).navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => (globalThis as unknown as Nav).navigator.serviceWorker.controller !== null, null, { timeout: 30_000 });
}

test('an /api navigation is not served by the service worker, another path is', async ({ page }) => {
  await waitForController(page);

  const other = await page.goto('/some/app/path');
  expect(other, 'navigation response').not.toBeNull();
  expect(other!.fromServiceWorker(), 'a non-/api navigation gets the precached shell').toBe(true);

  const api = await page.goto('/api/v1/health');
  expect(api, 'navigation response').not.toBeNull();
  expect(api!.fromServiceWorker(), '/api navigations go to the network').toBe(false);
});
