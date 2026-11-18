import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { hrefs, resolveRoute } from './routes';
import { useRoute, useShellShortcuts } from './use-route';

function Probe() {
  useShellShortcuts();
  const route = useRoute();
  return <output data-testid="route">{route ? `${route.name}|${JSON.stringify(route.params)}|${route.hideNav}` : 'none'}</output>;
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
    for (const path of ['/library', '/song/abc', '/tuner', '/theory', '/lesson/doc-khuong', '/settings', '/setup']) {
      expect(resolveRoute(path).kind, path).toBe('match');
    }
  });

  it('resolves the hidden #/dev/pitch readout with the nav shown', () => {
    expect(resolveRoute('/dev/pitch')).toEqual({ kind: 'match', route: { name: 'devPitch', params: {}, hideNav: false } });
    expect(hrefs.devPitch()).toBe('#/dev/pitch');
  });

  it('a deep link to a song carries the id and hides the nav', () => {
    expect(resolveRoute('/song/abc')).toEqual({
      kind: 'match',
      route: { name: 'song', params: { id: 'abc' }, hideNav: true },
    });
    const lesson = resolveRoute('/lesson/x');
    expect(lesson.kind === 'match' && lesson.route.hideNav).toBe(true);
    const tuner = resolveRoute('/tuner');
    expect(tuner.kind === 'match' && tuner.route.hideNav).toBe(false);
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
    expect(screen.getByTestId('route').textContent).toBe('library|{}|false');
  });

  it('shows the song id from a deep link', async () => {
    setHash('#/song/abc');
    render(<Probe />);
    await act(async () => {});
    expect(screen.getByTestId('route').textContent).toBe('song|{"id":"abc"}|true');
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
