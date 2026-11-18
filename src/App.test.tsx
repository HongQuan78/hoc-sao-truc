import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';

const setHash = (hash: string) => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

afterEach(() => setHash(''));

describe('App (composition root)', () => {
  it('a song deep link hides the nav and shows the song id', async () => {
    setHash('#/song/x');
    render(<App />);
    expect(await screen.findByText('Mã bài: x')).toBeTruthy();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Quay lại' }).getAttribute('href')).toBe('#/library');
  });

  it('highlights the Tuner nav item and renders the Tuner screen', async () => {
    setHash('#/tuner');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Máy đo nốt' })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(2); // rail + bottom bar; CSS shows one per breakpoint
    for (const nav of navs) {
      const current = nav.querySelector('[aria-current="page"]');
      expect(current?.getAttribute('href')).toBe('#/tuner');
      expect(current?.textContent).toBe('Máy đo nốt');
    }
    await act(async () => {});
  });

  it('#/dev/pitch renders the hidden readout, keeps the nav, and is not linked from it', async () => {
    setHash('#/dev/pitch');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Bật micro' })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(2);
    for (const nav of navs) {
      expect(nav.querySelector('a[href="#/dev/pitch"]')).toBeNull();
      expect(nav.querySelector('[aria-current="page"]')).toBeNull();
    }
    await act(async () => {});
  });
});
