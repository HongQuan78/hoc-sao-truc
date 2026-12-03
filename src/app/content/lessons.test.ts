import { describe, expect, it } from 'vitest';
import { octaveShift, playable, playbackMidi, stepShift, stepSoundingNotes, TOPICS } from '../../core/lessons';
import { lessonKeys, validateLesson, type Lesson } from '../../core/schemas';
import { catalogs } from '../i18n';
import { loadChart } from './fingering';
import { lessonBySlug, lessonLoaders, loadLessons } from './lessons';
import { songLoaders } from './songs';
import tapDrill from '../../test-fixtures/lessons/tap-drill.json';

describe('content/lessons (AD-9)', () => {
  it('every bundled lesson file is valid, named after its slug and uses known topics', async () => {
    const paths = Object.keys(lessonLoaders());
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const r = validateLesson(await lessonLoaders()[path]());
      expect(r.ok, `${path}: ${r.ok ? '' : r.error.detail}`).toBe(true);
      if (!r.ok) continue;
      expect(path.endsWith(`/${r.value.slug}.json`), path).toBe(true);
      for (const topic of r.value.topics) expect(TOPICS, path).toContain(topic);
    }
    const { lessons, errors } = await loadLessons();
    expect(errors).toEqual([]);
    expect(lessons.length).toBe(paths.length);
  });

  it('every prose key exists in both catalogs, and practice songs exist', async () => {
    const songs = Object.keys(songLoaders()).map((p) => p.replace(/^.*\//, '').replace(/\.json$/, ''));
    const { lessons } = await loadLessons();
    for (const lesson of lessons) {
      for (const key of lessonKeys(lesson)) {
        expect(catalogs.vi[key], `vi ${key}`).toBeTruthy();
        expect(catalogs.en[key], `en ${key}`).toBeTruthy();
      }
      if (lesson.practiceSong) expect(songs).toContain(lesson.practiceSong);
    }
  });

  it('ships "Mi, Fa, Sol": 4–8 steps, ending with a step that hides the note names', async () => {
    const r = await lessonBySlug('mi-fa-sol');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const lesson: Lesson = r.value;
    expect(lesson.chapter).toBe('staff');
    expect(lesson.steps.length).toBeGreaterThanOrEqual(4);
    expect(lesson.steps.length).toBeLessThanOrEqual(8);
    const lastStep = lesson.steps.at(-1)!;
    expect('showNames' in lastStep && lastStep.showNames).toBe(false);
    expect(lesson.practiceSong).toBe('trong-com');
  });

  it('every play step fits each shipped flute under one shift, keeping written order and intervals', async () => {
    const { lessons } = await loadLessons();
    for (const tong of ['C', 'D', 'E', 'F', 'G', 'A', 'Bb']) {
      const chart = loadChart(tong, 6);
      expect(chart.ok, tong).toBe(true);
      if (!chart.ok) continue;
      for (const lesson of lessons) {
        for (const [i, step] of lesson.steps.entries()) {
          const written = stepSoundingNotes(step);
          const shift = stepShift(step, chart.value);
          const where = `${lesson.slug} step ${i} on ${tong}`;
          if (step.type === 'play') expect(shift, where).not.toBeNull();
          if (shift !== null) expect(shift % 12, where).toBe(0);
          const sounding = written.map((w) => playbackMidi(w, shift));
          for (let k = 1; k < written.length; k++) {
            expect(sounding[k] - sounding[k - 1], where).toBe(written[k] - written[k - 1]);
          }
        }
      }
    }
    // A chart without that pitch class: the step can't be played, so it degrades to choose.
    const narrow = { schemaVersion: 1, tong: 'D', holes: 6 as const, entries: [{ midi: 74, holes: Array(6).fill('closed'), register: 'base' as const, nameKey: 'fingering.name.all' }] };
    expect(playable([64], narrow)).toBe(false);
  });

  it('"Mi, Fa, Sol" keeps Mi below Sol on sáo Sol and sáo Fa (listen answer and read-all order)', async () => {
    const r = await lessonBySlug('mi-fa-sol');
    if (!r.ok) throw new Error('missing lesson');
    const listen = r.value.steps.find((s) => s.type === 'listen');
    const readAll = r.value.steps.at(-1);
    if (listen?.type !== 'listen' || readAll?.type !== 'play') throw new Error('unexpected lesson shape');
    const expected = { G: { shift: 12, readAll: [76, 77, 79] }, F: { shift: 24, readAll: [88, 89, 91] } } as const;
    for (const [tong, want] of Object.entries(expected)) {
      const chart = loadChart(tong, 6);
      if (!chart.ok) throw new Error(tong);
      const listenShift = stepShift(listen, chart.value);
      const sound = listen.sound.map((m) => playbackMidi(m, listenShift));
      expect(sound[1], tong).toBeGreaterThan(sound[0]); // "Cao hơn" stays the right answer
      expect(octaveShift(readAll.targets, chart.value), tong).toBe(want.shift);
      expect(readAll.targets.map((m) => m + want.shift)).toEqual(want.readAll);
    }
  });

  it('skips (and reports) an invalid file, an unknown topic or a slug that does not match its name', async () => {
    const good = await lessonLoaders()[Object.keys(lessonLoaders())[0]]();
    const slug = (good as { slug: string }).slug;
    const { lessons, errors } = await loadLessons({
      [`/lessons/${slug}.json`]: async () => good,
      '/lessons/renamed.json': async () => good,
      '/lessons/topic.json': async () => ({ ...(good as object), slug: 'topic', topics: ['nope'] }),
      '/lessons/broken.json': async () => {
        throw new Error('bad json');
      },
    });
    expect(lessons.map((l) => l.slug)).toEqual([slug]);
    expect(errors).toHaveLength(3);
    expect(errors.every((e) => e.code === 'content.schema')).toBe(true);
  });

  it('an unknown slug is a typed content error, never a throw', async () => {
    const r = await lessonBySlug('nope');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('content.schema');
  });

  it('the test-only Gõ nhịp fixture is a valid lesson', () => {
    expect(validateLesson(tapDrill).ok).toBe(true);
  });
});
