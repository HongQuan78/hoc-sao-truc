import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { hrefs, resolveRoute } from './routes';
import { useRoute, useShellShortcuts } from './use-route';

function Probe() {
  useShellShortcuts();
  const route = useRoute();
  return <output data-testid="route">{route ? `${route.name}|${JSON.stringify(route.params)}|${route.layout}` : 'none'}</output>;
}

const setHash = (hash: string) => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

afterEach(() => setHash(''));

describe('resolveRoute', () => {
  it.each(['/nope', '/', '', '/song', '/song/a/b', '/library/x'])('redirects %j to /library', (path) => {
    expect(resolveRoute(path)).toEqual({ kind: 'redirect', to: '/library' });
  });

  it('resolves every spine route', () => {
    for (const path of ['/library', '/song/abc', '/tuner', '/theory', '/lesson/doc-khuong', '/settings', '/setup', '/signin', '/signup', '/reset', '/reset?token=x']) {
      expect(resolveRoute(path).kind, path).toBe('match');
    }
  });

  it('resolves the hidden #/dev/pitch readout with the nav shown', () => {
    expect(resolveRoute('/dev/pitch')).toEqual({ kind: 'match', route: { name: 'devPitch', params: {}, layout: 'page' } });
    expect(hrefs.devPitch()).toBe('#/dev/pitch');
  });

  it('a deep link to a song carries the id; each route names its shell layout', () => {
    expect(resolveRoute('/song/abc')).toEqual({
      kind: 'match',
      route: { name: 'song', params: { id: 'abc' }, layout: 'workspace' },
    });
    const layout = (path: string) => {
      const r = resolveRoute(path);
      return r.kind === 'match' ? r.route.layout : null;
    };
    expect(layout('/lesson/x')).toBe('focus');
    for (const path of ['/setup', '/signin', '/signup', '/reset?token=x']) expect(layout(path)).toBe('setup');
    for (const path of ['/library', '/tuner', '/theory', '/settings']) expect(layout(path), path).toBe('page');
  });

  it('a query never changes the route (#/settings?section=flute)', () => {
    expect(hrefs.settingsSection('flute')).toBe('#/settings?section=flute');
    expect(resolveRoute('/settings?section=flute')).toEqual({
      kind: 'match',
      route: { name: 'settings', params: {}, layout: 'page' },
    });
  });

  it('round-trips encoded ids', () => {
    const href = hrefs.song('starter:inh lả');
    const r = resolveRoute(href.slice(1));
    expect(r.kind === 'match' && r.route.params.id).toBe('starter:inh lả');
  });
});

describe('useRoute', () => {
  it('replaces an unknown hash with #/library', async () => {
    setHash('#/nope');
    render(<Probe />);
    await act(async () => {});
    expect(window.location.hash).toBe('#/library');
    expect(screen.getByTestId('route').textContent).toBe('library|{}|page');
  });

  it('shows the song id from a deep link', async () => {
    setHash('#/song/abc');
    render(<Probe />);
    await act(async () => {});
    expect(screen.getByTestId('route').textContent).toBe('song|{"id":"abc"}|workspace');
  });

  it('T / B / N shortcuts navigate', async () => {
    setHash('#/library');
    render(<Probe />);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }));
    });
    expect(window.location.hash).toBe('#/tuner');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'N' }));
    });
    expect(window.location.hash).toBe('#/theory');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }));
    });
    expect(window.location.hash).toBe('#/library');
  });

  it('ignores shortcuts typed into an input or pressed with a modifier', async () => {
    setHash('#/theory');
    render(
      <>
        <Probe />
        <input data-testid="field" />
      </>,
    );
    const field = screen.getByTestId('field');
    field.focus();
    await act(async () => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
    });
    expect(window.location.hash).toBe('#/theory');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', ctrlKey: true }));
    });
    expect(window.location.hash).toBe('#/theory');
  });
});
