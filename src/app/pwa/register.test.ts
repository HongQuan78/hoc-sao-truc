import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectShowUpdateBanner, usePwaStore } from '../stores/pwa-store';
import { registerPwa } from './register';

type Options = { onNeedRefresh?: () => void };

const mocks = vi.hoisted(() => ({
  updateSW: vi.fn(async () => {}),
  options: [] as Options[],
}));

vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: Options) => {
    mocks.options.push(options);
    return mocks.updateSW;
  },
}));

const initial = usePwaStore.getState();
afterEach(() => {
  usePwaStore.setState(initial, true);
  mocks.options.length = 0;
});

describe('registerPwa', () => {
  it('a waiting worker raises the banner with the registered updateSW, without reloading', () => {
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: {} });
    registerPwa();
    expect(mocks.options).toHaveLength(1);
    expect(selectShowUpdateBanner(usePwaStore.getState())).toBe(false);

    mocks.options[0].onNeedRefresh?.();

    const state = usePwaStore.getState();
    expect(selectShowUpdateBanner(state)).toBe(true);
    expect(state.updateSW).toBe(mocks.updateSW);
    expect(mocks.updateSW).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
