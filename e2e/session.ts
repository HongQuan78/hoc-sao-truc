/**
 * Stand-ins for the account API (story 40): these specs run against
 * `vite preview`, which has no API behind it. The real one is covered by
 * `server/test/integration/auth.test.ts` and `e2e/stack/auth.spec.ts`.
 */
import { expect, type Page, type Route } from '@playwright/test';

export const LAN = { id: 'e2e-user', email: 'lan@example.com', name: 'Lan Nguyễn' };

const answer = (route: Route, status: number, body: object) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** The session check answers "Lan is signed in": her runs are saved and she can import. */
export async function stubSession(page: Page): Promise<void> {
  await page.route('**/api/auth/get-session', (route) => answer(route, 200, { user: LAN }));
}

export type AuthStub = {
  /** What the API holds. A test may change it at any time. */
  session: boolean;
  verified: boolean;
  password: string;
  /** Codes to refuse the next calls with, by path end (`sign-in/email`). */
  refuse: Record<string, { status: number; code: string }>;
  /** Every request fails, as without a network. */
  down: boolean;
  /** The POSTs received, oldest first. */
  posts: { path: string; body: Record<string, unknown> }[];
};

/** A small account API with one account, `LAN`. */
export async function stubAuthApi(page: Page, initial: Partial<AuthStub> = {}): Promise<AuthStub> {
  const api: AuthStub = { session: false, verified: true, password: 'sao-truc-2026', refuse: {}, down: false, posts: [], ...initial };
  await page.route('**/api/auth/**', async (route) => {
    if (api.down) return route.abort('internetdisconnected');
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/auth/', '');
    if (request.method() === 'GET') return answer(route, 200, { user: api.session ? LAN : null });
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    api.posts.push({ path, body });
    const refused = api.refuse[path];
    if (refused) return answer(route, refused.status, { code: refused.code });
    switch (path) {
      case 'sign-in/email':
        if (body.email !== LAN.email || body.password !== api.password) return answer(route, 401, { code: 'auth.invalidCredentials' });
        if (!api.verified) return answer(route, 403, { code: 'auth.unverified' });
        api.session = true;
        return answer(route, 200, { user: LAN });
      case 'reset-password':
        api.password = String(body.newPassword);
        api.session = true;
        return answer(route, 200, { user: LAN });
      case 'sign-out':
        api.session = false;
        return answer(route, 200, { ok: true });
      default:
        return answer(route, 200, { ok: true });
    }
  });
  return api;
}

/** The bits of IndexedDB the seed uses (this tsconfig has no DOM lib). */
type IdbTx = { objectStore(name: string): { put(value: unknown): void }; oncomplete: (() => void) | null; onerror: (() => void) | null; error: unknown };
type IdbDb = { transaction(names: string[], mode: 'readwrite'): IdbTx; close(): void };
type IdbOpen = { result: IdbDb; error: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

/** Stores an active flute profile straight in IndexedDB, so the Library does not lead to Setup. Ends on the Tuner. */
export async function seedFlute(page: Page): Promise<void> {
  await page.goto('/#/tuner');
  await expect(page.getByTestId('tuner-no-profile')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(
    () =>
      new Promise<void>((done, fail) => {
        const open = (globalThis as unknown as { indexedDB: { open(name: string): IdbOpen } }).indexedDB.open('flutepractice');
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(['InstrumentProfile', 'Settings'], 'readwrite');
          tx.objectStore('InstrumentProfile').put({ id: 'e2e-flute', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 });
          tx.objectStore('Settings').put({
            id: 'settings',
            activeProfileId: 'e2e-flute',
            naming: { style: 'solfege', octaveNumbers: false, accidentals: 'sharp', fingeringNames: false, holeDiagram: true },
            theme: 'system',
            language: 'vi',
            largeText: false,
            address: 'ban',
            noiseGateRms: 0.01,
          });
          tx.oncomplete = () => {
            db.close();
            done();
          };
          tx.onerror = () => fail(tx.error);
        };
      }),
  );
  await page.reload();
  await expect(page.getByTestId('tuner-no-profile')).toHaveCount(0);
}
