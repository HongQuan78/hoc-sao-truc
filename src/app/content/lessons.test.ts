import { describe, expect, it } from 'vitest';
import { CHAPTERS, lessonForTopic, octaveShift, playable, playbackMidi, stepShift, stepSoundingNotes, TOPICS, type Topic } from '../../core/lessons';
import { fingeringFor } from '../../core/music';
import { HINT_CONTEXTS, HINT_STATES, lessonKeys, validateHints, validateLesson, type Lesson } from '../../core/schemas';
import { catalogs } from '../i18n';
import { loadChart } from './fingering';
import { loadHints, rawHints } from './hints';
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

  it('ships exactly the ten MVP lessons in the EXPERIENCE.md order, every chapter non-empty', async () => {
    const { lessons } = await loadLessons();
    expect(lessons.map((l) => `${l.chapter}:${l.order}:${l.slug}`)).toEqual([
      'staff:1:khuong-nhac-khoa-sol',
      'staff:2:mi-fa-sol',
      'staff:3:ten-not-quang-tam',
      'rhythm:1:not-den-not-trang',
      'rhythm:2:dem-phach',
      'rhythm:3:not-moc-don-dau-lang',
      'keys:1:dau-thang-dau-giang',
      'keys:2:tong-sao',
      'technique:1:bang-bam-nua-lo',
      'technique:2:lay-luyen-vuot-rung',
    ]);
    for (const chapter of CHAPTERS) expect(lessons.some((l) => l.chapter === chapter), chapter).toBe(true);
  });

  it('every lesson has 4–8 steps and 2–5 minutes, starts with an explain step, and has at least two explains and two exercises', async () => {
    const { lessons } = await loadLessons();
    for (const lesson of lessons) {
      expect(lesson.steps.length, lesson.slug).toBeGreaterThanOrEqual(4);
      expect(lesson.steps.length, lesson.slug).toBeLessThanOrEqual(8);
      expect(lesson.minutes, lesson.slug).toBeGreaterThanOrEqual(2);
      expect(lesson.minutes, lesson.slug).toBeLessThanOrEqual(5);
      expect(lesson.steps[0].type, lesson.slug).toBe('explain');
      expect(lesson.steps.filter((s) => s.type === 'explain').length, lesson.slug).toBeGreaterThanOrEqual(2);
      expect(lesson.steps.filter((s) => s.type !== 'explain').length, lesson.slug).toBeGreaterThanOrEqual(2);
    }
  });

  it('topics resolve to the lessons story 14 links to (first declaring lesson in suggested order)', async () => {
    const { lessons } = await loadLessons();
    const resolve = (topic: Topic) => lessons.find((l) => l.topics.includes(topic))?.slug;
    expect(resolve('staff.notes')).toBe('mi-fa-sol');
    expect(resolve('rhythm.counting')).toBe('dem-phach');
    expect(resolve('keys.tong')).toBe('tong-sao');
    expect(resolve('staff.basics')).toBe('khuong-nhac-khoa-sol');
    expect(lessons.find((l) => l.slug === 'khuong-nhac-khoa-sol')?.topics).not.toContain('staff.notes');
  });

  it('the half-hole lesson asks for a note that is a half hole on sáo Rê', async () => {
    const r = await lessonBySlug('bang-bam-nua-lo');
    if (!r.ok) throw new Error('missing lesson');
    const chart = loadChart('D', 6);
    if (!chart.ok) throw new Error('D');
    const half = r.value.steps.filter((s) => s.type === 'play').find((s) => {
      const shift = stepShift(s, chart.value);
      expect(shift).not.toBeNull();
      return shift !== null && s.targets.some((m) => fingeringFor(m + shift, chart.value)?.holes.includes('half'));
    });
    expect(half).toBeDefined();
  });

  it('"Tông sáo là gì?": on sáo Rê the play target is the all-holes-covered note', async () => {
    const r = await lessonBySlug('tong-sao');
    if (!r.ok) throw new Error('missing lesson');
    const chart = loadChart('D', 6);
    if (!chart.ok) throw new Error('D');
    const play = r.value.steps.find((s) => s.type === 'play');
    if (play?.type !== 'play') throw new Error('no play step');
    const shift = stepShift(play, chart.value);
    expect(shift).not.toBeNull();
    const entry = fingeringFor(play.targets[0] + (shift ?? 0), chart.value);
    expect(entry?.holes.every((h) => h === 'closed')).toBe(true);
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
          if (written.length > 0) expect(shift, where).not.toBeNull();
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
      const sound = stepSoundingNotes(listen).map((m) => playbackMidi(m, listenShift));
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

describe('content/hints.json (AD-9, story 14)', () => {
  it('is valid: every (state, context) pair exactly once', () => {
    const r = loadHints();
    expect(r.ok, r.ok ? '' : r.error.detail).toBe(true);
    if (!r.ok) return;
    for (const state of HINT_STATES) {
      for (const context of HINT_CONTEXTS[state]) {
        expect(r.value.notes.filter((n) => n.state === state && n.context === context), `${state}:${context}`).toHaveLength(1);
      }
    }
    expect(r.value.notes).toHaveLength(HINT_STATES.reduce((n, s) => n + HINT_CONTEXTS[s].length, 0));
  });

  it('every topic resolves to a bundled lesson, as the story 14 table says', async () => {
    const r = loadHints();
    if (!r.ok) throw new Error('invalid hints.json');
    const { lessons } = await loadLessons();
    const want = { wrong: 'mi-fa-sol', missed: 'not-den-not-trang', offpitch: 'bang-bam-nua-lo', octave: 'ten-not-quang-tam' } as const;
    for (const n of r.value.notes) {
      expect(lessonForTopic(lessons, n.topic)?.slug, `${n.state}:${n.context}`).toBe(want[n.state]);
    }
    expect(r.value.onTime.belowPct).toBe(70);
    expect(lessonForTopic(lessons, r.value.onTime.topic)?.slug).toBe('dem-phach');
  });

  it('every tip key is in both catalogs', () => {
    const r = loadHints();
    if (!r.ok) throw new Error('invalid hints.json');
    for (const n of r.value.notes) {
      expect(catalogs.vi[n.tipKey], `vi ${n.tipKey}`).toBeTruthy();
      expect(catalogs.en[n.tipKey], `en ${n.tipKey}`).toBeTruthy();
    }
  });

  it('a missing or duplicated pair is content.schema, never a throw', () => {
    const raw = rawHints() as { notes: unknown[] };
    const missing = loadHints({ ...raw, notes: raw.notes.slice(1) });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe('content.schema');
    expect(validateHints({ ...raw, notes: [...raw.notes, raw.notes[0]] }).ok).toBe(false);
  });
});
