import { describe, expect, it } from 'vitest';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { rangeOf, suggestTranspose } from '../../core/music';
import { parseScore } from '../../core/musicxml';
import { validateSongContent } from '../../core/schemas';
import { catalogs } from '../i18n';
import { loadChart } from './fingering';
import { loadStarterSongs, songLoaders } from './songs';

describe('content/songs (AD-9)', () => {
  it('ships the three provisional dân ca starter songs, valid and easiest first', async () => {
    const { songs, errors } = await loadStarterSongs();
    expect(errors).toEqual([]);
    expect(songs.map((s) => s.slug).sort()).toEqual(['beo-dat-may-troi', 'ly-cay-da', 'trong-com']);
    expect(songs.map((s) => s.title).sort()).toEqual(['Bèo dạt mây trôi', 'Lý cây đa', 'Trống cơm']);
    expect(songs.map((s) => s.difficulty)).toEqual([...songs.map((s) => s.difficulty)].sort());
    for (const s of songs) {
      expect(s.provisional).toBe(true);
      expect(s.contentVersion).toBeGreaterThanOrEqual(1);
      expect(catalogs.vi[s.originKey], s.originKey).toBeTruthy();
      expect(catalogs.en[s.originKey], s.originKey).toBeTruthy();
    }
  });

  it('every song parses to a single melody line that fits a 6-hole sáo Rê', async () => {
    const chart = loadChart('D', 6);
    if (!chart.ok) throw new Error('no chart');
    for (const path of Object.keys(songLoaders())) {
      const raw = await songLoaders()[path]();
      const song = validateSongContent(raw);
      expect(song.ok, path).toBe(true);
      if (!song.ok) continue;
      const tree = parseXmlTree(song.value.musicXml);
      expect(tree.ok, path).toBe(true);
      if (!tree.ok) continue;
      const parsed = parseScore(tree.value, path);
      expect(parsed.ok, path).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.value.meta.title).toBe(song.value.title);
      expect(parsed.value.notes.length).toBeGreaterThan(10);
      // Bar labels run 1, 2, 3… after an optional pickup "0", so UI bar numbers are right.
      const labels = tree.value.children
        .find((c) => c.name === 'part')!
        .children.filter((c) => c.name === 'measure')
        .map((m) => m.attrs.number);
      const first = labels[0] === '0' ? 0 : 1;
      expect(labels, path).toEqual(labels.map((_, i) => String(i + first)));
      expect(suggestTranspose(parsed.value.notes, rangeOf(chart.value)), path).toBe(0);
      // No cross-origin URL may ship in the bundle (AD-10): no DOCTYPE with a DTD URL.
      expect(song.value.musicXml).not.toMatch(/https?:\/\//);
    }
  });

  it('skips (and reports) a file with an unreadable schemaVersion or a slug that does not match its name', async () => {
    const good = await songLoaders()[Object.keys(songLoaders())[0]]();
    const slug = (good as { slug: string }).slug;
    const { songs, errors } = await loadStarterSongs({
      [`/songs/${slug}.json`]: async () => good,
      '/songs/future.json': async () => ({ ...(good as object), slug: 'future', schemaVersion: 99 }),
      '/songs/renamed.json': async () => good,
      '/songs/broken.json': async () => {
        throw new Error('chunk failed');
      },
    });
    expect(songs.map((s) => s.slug)).toEqual([slug]);
    expect(errors.map((e) => e.code)).toEqual(['content.schema', 'content.schema', 'content.schema']);
  });
});
