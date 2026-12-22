import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthClient } from '../../adapters/auth/client';
import { appError } from '../../core/errors';
import { err, ok } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { closeData, data } from '../data';
import { bootStorage } from '../storage/boot';
import { useDeviceSettingsStore } from '../stores/device-settings-store';
import { useLibraryStore } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useToastStore } from '../toast';
import { requireSignIn } from './guard';
import { changePassword, checkSession, leaveAuthScreens, rename, resetPassword, setAuthClient, signIn, signOut, signUp, startSession, takeLinkResult } from './session';
import { INITIAL_AUTH_STATE, isSignedIn, useAuthStore } from './store';

const lan = { id: 'u1', email: 'lan@example.com', name: 'Lan' };
const offline = err(appError('network.offline'));

let counter = 0;
let dbName = '';
let client: { [K in keyof AuthClient]: ReturnType<typeof vi.fn<AuthClient[K]>> };
/** What another open tab hears (it reloads on every message). */
let heard: unknown[];
let otherTab: BroadcastChannel;

const lastSignedIn = async () => {
  const r = await data.run((repos) => repos.device.get());
  return r.ok && r.value.lastSignedIn;
};
const toasts = () => useToastStore.getState().queue.map((q) => q.message);
const setOnline = (online: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
const messages = () => new Promise((resolve) => setTimeout(resolve, 30)).then(() => heard.length);

async function reboot(): Promise<void> {
  useAuthStore.setState(INITIAL_AUTH_STATE);
  await bootStorage(dbName);
}

beforeEach(async () => {
  client = {
    session: vi.fn<AuthClient['session']>(async () => ok(null)),
    signUp: vi.fn<AuthClient['signUp']>(async () => ok(undefined)),
    signIn: vi.fn<AuthClient['signIn']>(async () => ok(lan)),
    signOut: vi.fn<AuthClient['signOut']>(async () => ok(undefined)),
    resendVerification: vi.fn<AuthClient['resendVerification']>(async () => ok(undefined)),
    requestReset: vi.fn<AuthClient['requestReset']>(async () => ok(undefined)),
    resetPassword: vi.fn<AuthClient['resetPassword']>(async () => ok(lan)),
    updateProfile: vi.fn<AuthClient['updateProfile']>(async () => ok(undefined)),
    changePassword: vi.fn<AuthClient['changePassword']>(async () => ok(undefined)),
  };
  setAuthClient(client);
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  useToastStore.setState({ queue: [], held: false });
  dbName = `auth-session-${++counter}`;
  heard = [];
  otherTab = new BroadcastChannel('flutepractice-data');
  otherTab.addEventListener('message', (e) => heard.push((e as MessageEvent).data));
  await reboot();
});

afterEach(() => {
  otherTab.close();
  closeData();
  window.location.hash = '';
});

describe('session check', () => {
  it('confirms a session without telling other tabs or touching the device flag', async () => {
    client.session.mockResolvedValue(ok(lan));
    await checkSession();
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user: lan });
    expect(isSignedIn()).toBe(true);
    expect(await lastSignedIn()).toBe(false);
    expect(await messages()).toBe(0);
  });

  it('a guest with no session stays a guest, quietly', async () => {
    await checkSession();
    expect(useAuthStore.getState().status).toBe('signedOut');
    expect(toasts()).toEqual([]);
  });

  it.each(['network.offline', 'api.failed', 'auth.rateLimited'] as const)('a failed check (%s) keeps the device signed in; the next online event asks again', async (code) => {
    await signIn({ email: lan.email, password: 'x' });
    await reboot();
    client.session.mockResolvedValue(err(appError(code)));
    const stop = startSession();
    await vi.waitFor(() => expect(client.session).toHaveBeenCalledOnce());
    expect(useAuthStore.getState().status).toBe('unanswered');
    expect(isSignedIn()).toBe(true);
    expect(await lastSignedIn()).toBe(true);
    expect(toasts()).toEqual([]);

    client.session.mockResolvedValue(ok(lan));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    window.dispatchEvent(new Event('online'));
    expect(client.session).toHaveBeenCalledTimes(2); // answered: no more asking
    stop();
  });

  it('a session the server ended: guest, one toast, and none on the next start', async () => {
    await signIn({ email: lan.email, password: 'x' });
    const told = await messages();
    await reboot();
    await checkSession();
    expect(isSignedIn()).toBe(false);
    expect(await lastSignedIn()).toBe(false);
    expect(toasts()).toEqual(['Phiên đăng nhập đã hết — đăng nhập lại để lưu.']);
    expect(await messages()).toBe(told); // boot never posts
    useToastStore.setState({ queue: [] });
    await reboot();
    await checkSession();
    expect(toasts()).toEqual([]);
  });

  it('starting offline sends nothing; back online the real data returns', async () => {
    await useProfileStore.getState().create({ name: 'Sáo của Lan', tong: 'G', holes: 6 });
    await signIn({ email: lan.email, password: 'x' });
    const told = await messages();
    const online = setOnline(false);
    await reboot();
    expect(data.mode()).toBe('unknown');
    const stop = startSession();
    expect(client.session).not.toHaveBeenCalled();
    expect(useProfileStore.getState().profiles.map((p) => p.name)).not.toContain('Sáo của Lan');

    online.mockReturnValue(true);
    client.session.mockResolvedValue(ok(lan));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(useProfileStore.getState().profiles.map((p) => p.name)).toEqual(['Sáo của Lan']));
    expect(data.epoch()).toMatchObject({ mode: 'guest', userId: 'u1' });
    expect(await messages()).toBe(told);
    stop();
  });

  it('drops an answer that was on its way when the learner signed in', async () => {
    let answer = (_: Awaited<ReturnType<AuthClient['session']>>) => {};
    client.session.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const check = checkSession();
    await signIn({ email: lan.email, password: 'x' });
    answer(ok(null));
    await check;
    expect(useAuthStore.getState().status).toBe('signedIn');
  });
});

describe('signing in and out', () => {
  it('sign-in stores the flag, stamps the epoch and makes the other tabs reload', async () => {
    requireSignIn('import');
    expect(await signIn({ email: lan.email, password: 'sao-truc-2026' })).toEqual(ok(undefined));
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user: lan, prompt: null });
    expect(await lastSignedIn()).toBe(true);
    expect(data.epoch()).toMatchObject({ mode: 'guest', userId: 'u1' });
    expect(await messages()).toBe(1);
  });

  it('a refused sign-in changes nothing', async () => {
    client.signIn.mockResolvedValue(err(appError('auth.invalidCredentials')));
    expect(await signIn({ email: lan.email, password: 'x' })).toMatchObject({ ok: false });
    expect(isSignedIn()).toBe(false);
    expect(await lastSignedIn()).toBe(false);
    expect(await messages()).toBe(0);
  });

  it('a reset signs in too', async () => {
    await resetPassword({ token: 't', newPassword: 'mat-khau-moi' });
    expect(isSignedIn()).toBe(true);
    expect(await lastSignedIn()).toBe(true);
  });

  it('sign-out: Library, guest, toast, other tabs reload, and the rows stay', async () => {
    await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
    await signIn({ email: lan.email, password: 'x' });
    window.location.hash = '#/settings';
    await signOut();
    expect(window.location.hash).toBe('#/library');
    expect(isSignedIn()).toBe(false);
    expect(await lastSignedIn()).toBe(false);
    expect(data.epoch().userId).toBeNull();
    expect(toasts()).toEqual(['Đã đăng xuất.']);
    expect(await messages()).toBe(2);
    const profiles = await data.run((repos) => repos.profiles.list());
    expect(profiles.ok && profiles.value).toHaveLength(1);
  });

  it('sign-out offline: still signed in, and says why', async () => {
    await signIn({ email: lan.email, password: 'x' });
    window.location.hash = '#/settings';
    client.signOut.mockResolvedValue(offline);
    await signOut();
    expect(isSignedIn()).toBe(true);
    expect(await lastSignedIn()).toBe(true);
    expect(window.location.hash).toBe('#/settings');
    expect(useToastStore.getState().queue).toMatchObject([{ message: 'Chưa đăng xuất được.', detail: 'Đăng xuất cần có mạng. Bạn vẫn đang đăng nhập.' }]);
  });

  it('mail requests carry the app language', async () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    await signUp({ name: 'Lan', email: lan.email, password: 'sao-truc-2026' });
    expect(client.signUp).toHaveBeenCalledWith({ name: 'Lan', email: lan.email, password: 'sao-truc-2026', lang: 'en' });
  });
});

describe('profile', () => {
  it('rename updates the name on screen', async () => {
    await signIn({ email: lan.email, password: 'x' });
    await rename('Lan Nguyễn');
    expect(useAuthStore.getState().user?.name).toBe('Lan Nguyễn');
  });

  it('a call refused for lack of a session ends the session here too', async () => {
    await signIn({ email: lan.email, password: 'x' });
    client.changePassword.mockResolvedValue(err(appError('auth.required')));
    await changePassword({ currentPassword: 'x', newPassword: 'mat-khau-moi' });
    expect(isSignedIn()).toBe(false);
    expect(data.epoch().userId).toBeNull();
    expect(toasts()).toEqual(['Phiên đăng nhập đã hết — đăng nhập lại để lưu.']);
  });
});

describe('guard and routes', () => {
  it('requireSignIn: a guest gets the prompt; a last-signed-in device passes until the check answers', async () => {
    expect(requireSignIn('import')).toBe(false);
    expect(useAuthStore.getState().prompt).toBe('import');
    useAuthStore.setState({ prompt: null });
    await useDeviceSettingsStore.getState().update({ lastSignedIn: true });
    expect(requireSignIn('import')).toBe(true);
    useAuthStore.setState({ status: 'signedOut' });
    expect(requireSignIn('import')).toBe(false);
  });

  it('every import entry point goes through the guard', () => {
    useLibraryStore.getState().openImport(new File(['x'], 'a.musicxml'));
    expect(useLibraryStore.getState().importRequest).toMatchObject({ open: false, file: null });
    expect(useAuthStore.getState().prompt).toBe('import');
  });

  it('leaving the account screens returns to the starting route, else the Library', () => {
    window.location.hash = '#/signin';
    useAuthStore.setState({ returnTo: '/song/starter%3Atrong-com' });
    leaveAuthScreens();
    expect(window.location.hash).toBe('#/song/starter%3Atrong-com');
    leaveAuthScreens(); // elsewhere already: stays
    expect(window.location.hash).toBe('#/song/starter%3Atrong-com');
    window.location.hash = '#/signin';
    useAuthStore.setState({ returnTo: '/settings?section=flute' });
    leaveAuthScreens();
    expect(window.location.hash).toBe('#/settings?section=flute');
    expect(window.location.search).toBe(''); // the route's query stays behind the hash
    window.location.hash = '#/reset?token=x';
    useAuthStore.setState({ returnTo: null });
    leaveAuthScreens();
    expect(window.location.hash).toBe('#/library');
  });

  it('takes the verification result out of the address', () => {
    history.replaceState(null, '', '/?auth=verified&x=1#/signin');
    takeLinkResult();
    expect(useAuthStore.getState().linkResult).toBe('verified');
    expect(window.location.search + window.location.hash).toBe('?x=1#/signin');
    useAuthStore.setState({ linkResult: null });
    history.replaceState(null, '', '/?auth=bogus#/signin');
    takeLinkResult();
    expect(useAuthStore.getState().linkResult).toBeNull();
    expect(window.location.search).toBe('');
    history.replaceState(null, '', '/');
  });
});
