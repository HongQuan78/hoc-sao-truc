import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeMic, type FakePitchApi } from '../../app/practice/fake-mic';
import type { PracticeMic } from '../../app/practice/wait-practice';
import { bootStorage } from '../../app/storage/boot';
import { useProfileStore } from '../../app/stores/profile-store';
import { selectShowUpdateBanner, usePwaStore } from '../../app/stores/pwa-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { lessonAudio } from '../../app/theory/lesson-audio';
import { appError } from '../../core/errors';
import { DEFAULT_SETTINGS, type Lesson, type LessonStep } from '../../core/schemas';
import { lessonBySlug } from '../../app/content/lessons';

/** The engine is a scripted fake mic (recreated per test), and lesson sound is a stub with a settable clock. */
const h = vi.hoisted(() => ({
  mic: null as unknown as PracticeMic,
  clock: 0,
  patterns: [] as { onBeat: (i: number, accent: boolean) => void }[],
}));

vi.mock('../../app/audio-engine', () => ({
  engine: {
    get state() {
      return h.mic.state;
    },
    get lastError() {
      return h.mic.lastError;
    },
    get config() {
      return h.mic.config;
    },
    start: () => h.mic.start(),
    resume: () => h.mic.resume(),
    subscribeState: (fn: (s: string) => void) => h.mic.subscribeState(fn),
    pitch: { subscribe: (fn: (f: unknown) => void) => h.mic.pitch.subscribe(fn) },
  },
}));

vi.mock('../../app/theory/lesson-audio', () => ({
  lessonAudio: {
    playNotes: vi.fn(async () => ({ ok: true, value: undefined })),
    startPattern: vi.fn(async (p: { bpm: number; beatsPerBar: number }, onBeat: (i: number, accent: boolean) => void) => {
      h.patterns.push({ onBeat });
      return { t0: h.clock + (p.beatsPerBar * 60) / p.bpm, stop: vi.fn() };
    }),
    now: () => h.clock,
    release: vi.fn(),
  },
}));

/** The test-only Gõ nhịp fixture joins the bundled lessons. */
vi.mock('../../app/content/lessons', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../app/content/lessons')>();
  const fixture = (await import('../../test-fixtures/lessons/tap-drill.json')).default;
  const loaders = { ...real.lessonLoaders(), '/test-fixtures/lessons/tap-drill.json': async () => fixture };
  return {
    ...real,
    loadLessons: () => real.loadLessons(loaders),
    lessonBySlug: (slug: string) => real.lessonBySlug(slug, loaders),
  };
});

import { LessonScreen } from './LessonScreen';
import { TheoryScreen } from './TheoryScreen';

let fake: FakePitchApi;
let counter = 0;
/** findBy* under full-suite parallel load can exceed the 1 s default. */
const SLOW = { timeout: 5000 };

beforeEach(async () => {
  const f = createFakeMic();
  h.mic = f.mic;
  fake = f.api;
  h.clock = 0;
  h.patterns = [];
  vi.mocked(lessonAudio.playNotes).mockClear();
  vi.mocked(lessonAudio.startPattern).mockClear();
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useTheoryStore.setState({ progress: {}, loaded: false });
  usePwaStore.setState({ needRefresh: false, lessonActive: false, dismissed: false });
  await bootStorage(`theory-test-${++counter}`);
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
});

async function withFlute(tong = 'D') {
  const r = await useProfileStore.getState().create({ name: 'Sáo', tong, holes: 6 });
  if (!r.ok) throw new Error('create failed');
}

const player = () => screen.getByTestId('lesson-player');
const stepIndex = () => Number(player().dataset.step);
const next = () => screen.getByTestId('lesson-next') as HTMLButtonElement;
const option = (label: string) => screen.getAllByTestId('quiz-option').find((b) => b.textContent?.endsWith(label))!;

async function openLesson(slug = 'mi-fa-sol') {
  const view = render(<LessonScreen params={{ slug }} />);
  await screen.findByTestId('lesson-player', {}, SLOW);
  // Flush effects so the key listener is attached before any key is fired.
  await act(async () => {});
  return view;
}

/** Solves the choose step (index 1) of "Mi, Fa, Sol". */
function solveChoose() {
  fireEvent.click(option('Fa'));
  expect(next().disabled).toBe(false);
  fireEvent.click(next());
}

describe('Theory home (CAP-12)', () => {
  it('first visit: "Học tiếp" suggests "Đọc khuông nhạc · Bài 1: Khuông nhạc & khóa Sol"; every chapter lists its lessons', async () => {
    render(<TheoryScreen />);
    const card = await screen.findByTestId('theory-continue', {}, SLOW);
    expect(card.dataset.slug).toBe('khuong-nhac-khoa-sol');
    expect(card.textContent).toContain('Đọc khuông nhạc · Bài 1 · 3 phút');
    expect(card.textContent).toContain('Khuông nhạc & khóa Sol');
    expect(within(card).getByTestId('theory-continue-link').textContent).toBe('Bắt đầu học');
    const chapters = screen.getAllByTestId('theory-chapter');
    expect(chapters.map((c) => c.dataset.chapter)).toEqual(['staff', 'rhythm', 'keys', 'technique']);
    // No chapter says more is coming until all its lessons are done.
    expect(chapters.filter((c) => c.textContent?.includes('Thêm bài học sẽ có sau.'))).toEqual([]);
    const slugsOf = (id: string) =>
      within(chapters.find((c) => c.dataset.chapter === id)!)
        .getAllByTestId('lesson-card')
        .map((c) => c.dataset.slug);
    expect(slugsOf('staff')).toEqual(['khuong-nhac-khoa-sol', 'mi-fa-sol', 'ten-not-quang-tam']);
    // The rhythm chapter also holds the test-only Gõ nhịp fixture.
    expect(slugsOf('rhythm')).toEqual(['not-den-not-trang', 'tap-drill', 'dem-phach', 'not-moc-don-dau-lang']);
    expect(slugsOf('keys')).toEqual(['dau-thang-dau-giang', 'tong-sao']);
    expect(slugsOf('technique')).toEqual(['bang-bam-nua-lo', 'lay-luyen-vuot-rung']);
    const lessonCard = screen.getAllByTestId('lesson-card').find((c) => c.dataset.slug === 'mi-fa-sol')!;
    expect(lessonCard.textContent).toContain('Bài 2 · 3 phút');
  });

  it('an all-done chapter shows ✓ and says more is coming', async () => {
    await useTheoryStore.getState().markDone('dau-thang-dau-giang');
    await useTheoryStore.getState().markDone('tong-sao');
    useTheoryStore.setState({ progress: {}, loaded: false });
    render(<TheoryScreen />);
    await screen.findByTestId('theory-continue', {}, SLOW);
    const chapters = screen.getAllByTestId('theory-chapter');
    expect(chapters.filter((c) => c.textContent?.includes('Thêm bài học sẽ có sau.')).map((c) => c.dataset.chapter)).toEqual(['keys']);
  });
});

describe('Lesson player (CAP-12) — matrix', () => {
  it('resume: leaving at step 3 and reloading shows "Đang học · bước 3/6" and resumes there', async () => {
    await withFlute();
    const view = await openLesson();
    expect(stepIndex()).toBe(0);
    expect(usePwaStore.getState().lessonActive).toBe(true);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(stepIndex()).toBe(1);
    solveChoose();
    expect(stepIndex()).toBe(2);
    // Saved on the step change itself, before any exit.
    await waitFor(async () => {
      const stored = await useStorageStore.getState().db!.LessonProgress.get('mi-fa-sol');
      expect(stored?.currentStep).toBe(2);
    });
    view.unmount(); // ✕ exit
    expect(usePwaStore.getState().lessonActive).toBe(false);
    await waitFor(async () => {
      const stored = await useStorageStore.getState().db!.LessonProgress.get('mi-fa-sol');
      expect(stored?.currentStep).toBe(2);
    });

    // Reload: the in-memory progress is gone; it comes back from IndexedDB.
    useTheoryStore.setState({ progress: {}, loaded: false });
    const home = render(<TheoryScreen />);
    const card = await screen.findByTestId('theory-continue', {}, SLOW);
    expect(card.textContent).toContain('Đang học · bước 3/6');
    expect(within(card).getByTestId('theory-continue-link').textContent).toBe('Học tiếp');
    const lessonCard = screen.getAllByTestId('lesson-card').find((c) => c.dataset.slug === 'mi-fa-sol')!;
    expect(within(lessonCard).getByTestId('lesson-card-progress').textContent).toBe('Đang học · bước 3/6');
    home.unmount();
    await openLesson();
    expect(stepIndex()).toBe(2);
    expect(player().dataset.stepType).toBe('play');
  });

  it('cold load: a deep link opened while the database is still booting resumes at the saved step', async () => {
    await withFlute();
    await useTheoryStore.getState().saveStep('mi-fa-sol', 3);
    const db = useStorageStore.getState().db!;
    // Reload: no progress in memory and the database not open yet.
    useTheoryStore.setState({ progress: {}, loaded: false });
    useStorageStore.setState({ db: null, issue: null });
    render(<LessonScreen params={{ slug: 'mi-fa-sol' }} />);
    await screen.findByText('Đang mở bài học…', {}, SLOW);
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByTestId('lesson-player')).toBeNull();
    expect(useTheoryStore.getState().loaded).toBe(false);
    act(() => useStorageStore.getState().setDb(db));
    await screen.findByTestId('lesson-player', {}, SLOW);
    expect(stepIndex()).toBe(3);
    // Opening did not overwrite the saved step with 0.
    const stored = await db.LessonProgress.get('mi-fa-sol');
    expect(stored?.currentStep).toBe(3);
  });

  it('cold load: the flute profile hydrating after the progress read still opens the resumed play step in mic mode', async () => {
    await withFlute();
    await useTheoryStore.getState().saveStep('mi-fa-sol', 2);
    const profiles = useProfileStore.getState().profiles;
    // Reload: progress comes from the open database, but profiles are not hydrated yet.
    useTheoryStore.setState({ progress: {}, loaded: false });
    useProfileStore.setState({ profiles: [], loaded: false });
    render(<LessonScreen params={{ slug: 'mi-fa-sol' }} />);
    await waitFor(() => expect(useTheoryStore.getState().loaded).toBe(true), SLOW);
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(screen.queryByTestId('lesson-player')).toBeNull();
    act(() => useProfileStore.getState().hydrate(profiles));
    await screen.findByTestId('lesson-player', {}, SLOW);
    expect(stepIndex()).toBe(2);
    expect(screen.getByTestId('play-step').dataset.mode).toBe('mic');
  });

  it('storage failed (no db, an issue set): Theory home and the lesson still render from step 0 with no progress', async () => {
    const db = useStorageStore.getState().db!;
    useStorageStore.setState({ db: null, issue: appError('storage.blocked', 'test') });
    useTheoryStore.setState({ progress: {}, loaded: false });
    try {
      const home = render(<TheoryScreen />);
      const card = await screen.findByTestId('theory-continue', {}, SLOW);
      expect(card.dataset.slug).toBe('khuong-nhac-khoa-sol');
      expect(within(card).getByTestId('theory-continue-link').textContent).toBe('Bắt đầu học');
      home.unmount();
      await openLesson();
      expect(stepIndex()).toBe(0);
      expect(useTheoryStore.getState().progress).toEqual({});
    } finally {
      db.close();
      useStorageStore.setState({ issue: null });
    }
  });

  it('opening a never-started lesson and leaving at once saves nothing', async () => {
    const view = await openLesson();
    view.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(useTheoryStore.getState().progress['mi-fa-sol']).toBeUndefined();
    expect(await useStorageStore.getState().db!.LessonProgress.get('mi-fa-sol')).toBeUndefined();
  });

  it.each([
    ['F', 24, [88, 91], 88],
    ['G', 12, [76, 79], 76],
  ])('sound follows the step shift on sáo %s (+%i): listen plays a rising pair, a staff tap plays the shifted note', async (tong, _shift, pair, first) => {
    await withFlute(tong);
    await openLesson();
    const firstNote = document.querySelector('.mini-staff g[data-midi="64"]')!;
    fireEvent.click(firstNote);
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith([first]);
    fireEvent.click(next());
    solveChoose();
    fireEvent.click(screen.getByTestId('lesson-skip'));
    fireEvent.click(option('Mi'));
    fireEvent.click(next());
    expect(player().dataset.stepType).toBe('listen');
    fireEvent.click(screen.getByTestId('listen-play'));
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith(pair, {});
  });

  it('wrong choice: shows the right answer and a one-line why, allows a retry, no penalty; keys 1–4 answer', async () => {
    await openLesson();
    fireEvent.click(next());
    expect(next().disabled).toBe(true);
    fireEvent.keyDown(window, { key: '1' }); // Mi for a Fa note
    const feedback = screen.getByTestId('choice-feedback');
    expect(feedback.dataset.result).toBe('wrong');
    expect(feedback.textContent).toContain('✕');
    expect(feedback.textContent).toContain('Chưa đúng — đáp án là Fa.');
    expect(feedback.textContent).toContain('Nốt ở khe thứ nhất, giữa dòng 1 và dòng 2, là Fa.');
    expect(next().disabled).toBe(true);
    fireEvent.keyDown(window, { key: '2' });
    expect(feedback.dataset.result).toBe('correct');
    expect(feedback.textContent).toContain('✓');
    expect(next().disabled).toBe(false);
  });

  it('play: an octave-high hold shows ↑8 and its word, then the right note within 50c ≥ 300 ms is ✓', async () => {
    await withFlute('D');
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    expect(screen.getByTestId('play-step').dataset.mode).toBe('mic');
    // Sáo Rê: the step moves up one octave, so written E4 sounds as E5 (76).
    expect(screen.getByTestId('lesson-fingering').dataset.midi).toBe('76');
    expect(screen.getByTestId('lesson-shift-note').textContent).toBe('Trên sáo này, nốt kêu cao hơn nốt viết trên khuông một quãng tám — vẫn là nốt đó.');
    fireEvent.click(screen.getByTestId('lesson-mic-start'));
    await waitFor(() => expect(h.mic.state).toBe('running'));
    await screen.findByText('Mình đang nghe…', {}, SLOW);
    act(() => fake.hold(88, 400));
    const feedback = screen.getByTestId('play-feedback');
    expect(feedback.dataset.state).toBe('octave');
    expect(feedback.textContent).toContain('↑8');
    expect(feedback.textContent).toContain('Quãng tám');
    expect(feedback.textContent).toContain('cao một quãng tám');
    expect(next().disabled).toBe(true);
    act(() => fake.rest(200));
    act(() => fake.hold(76.2, 400));
    expect(screen.getByTestId('play-feedback').dataset.state).toBe('correct');
    expect(screen.getByTestId('play-feedback').textContent).toContain('✓');
    expect(next().disabled).toBe(false);
  });

  it('skip: "Bỏ qua" turns the step into a choose step with the mic note', async () => {
    await withFlute();
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    expect(screen.getAllByTestId('mini-staff-name').map((n) => n.textContent)).toEqual(['Mi']);
    fireEvent.click(screen.getByTestId('lesson-skip'));
    const step = screen.getByTestId('play-step');
    expect(step.dataset.mode).toBe('choose');
    expect(screen.getByTestId('mic-note').textContent).toBe('Bật micro để thổi thử.');
    // The fallback question never shows the answer under the staff.
    expect(screen.queryAllByTestId('mini-staff-name')).toEqual([]);
    fireEvent.click(option('Mi'));
    expect(next().disabled).toBe(false);
  });

  it('8 s of silence turns the step into a choose step', async () => {
    await withFlute();
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    fireEvent.click(screen.getByTestId('lesson-mic-start'));
    await screen.findByText('Mình đang nghe…', {}, SLOW);
    act(() => fake.rest(8200));
    expect(screen.getByTestId('play-step').dataset.mode).toBe('choose');
    expect(screen.getByTestId('mic-note')).toBeTruthy();
  });

  it('back: ← goes to the nearest earlier explain step; Tiếp returns to the furthest step reached', async () => {
    await withFlute();
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    fireEvent.click(screen.getByTestId('lesson-skip'));
    fireEvent.click(option('Mi'));
    fireEvent.click(next());
    expect(stepIndex()).toBe(3); // listen
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(stepIndex()).toBe(0);
    fireEvent.click(next());
    expect(stepIndex()).toBe(3);
    fireEvent.click(screen.getByTestId('lesson-back'));
    expect(stepIndex()).toBe(0);
  });

  it('mic denied: every play step is answered by choice, and the lesson ends marked done with the practice link', async () => {
    await withFlute();
    fake.deny();
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    // Thổi thử: the mic is refused, so it becomes a choose step.
    fireEvent.click(screen.getByTestId('lesson-mic-start'));
    await waitFor(() => expect(screen.getByTestId('play-step').dataset.mode).toBe('choose'));
    expect(screen.getByTestId('mic-note')).toBeTruthy();
    fireEvent.click(option('Mi'));
    fireEvent.click(next());
    // Nghe & nhận: replayable, and the notes show on the staff once answered.
    fireEvent.click(screen.getByTestId('listen-play'));
    expect(screen.getByTestId('listen-play').textContent).toBe('Nghe lại');
    fireEvent.click(option('Cao hơn'));
    expect(screen.getAllByTestId('mini-staff-name').map((n) => n.textContent)).toEqual(['Mi', 'Sol']);
    fireEvent.click(next());
    // Explain without names.
    expect(screen.queryAllByTestId('mini-staff-name')).toEqual([]);
    fireEvent.click(next());
    // The last step hides the names; the mic already failed, so it starts as choose.
    expect(screen.getByTestId('play-step').dataset.mode).toBe('choose');
    expect(screen.queryAllByTestId('mini-staff-name')).toEqual([]);
    // Tiếp stays disabled until every target of the step is answered.
    expect(next().disabled).toBe(true);
    fireEvent.click(option('Mi'));
    expect(next().disabled).toBe(true);
    fireEvent.click(option('Fa'));
    expect(next().disabled).toBe(true);
    fireEvent.click(option('Sol'));
    expect(next().disabled).toBe(false);
    expect(next().textContent).toBe('Xong bài');
    fireEvent.click(next());

    const done = screen.getByTestId('lesson-done');
    expect(done.textContent).toContain('Xong bài.');
    expect(done.textContent).toContain('Giờ bạn đọc được 3 nốt trên khuông.');
    const link = within(done).getByTestId('lesson-practice-link') as HTMLAnchorElement;
    expect(link.textContent).toBe('Luyện bài có nốt này: Trống cơm');
    expect(link.getAttribute('href')).toBe('#/song/starter%3Atrong-com');
    await waitFor(() => expect(useTheoryStore.getState().progress['mi-fa-sol']?.done).toBe(true));
  });

  it('done: the card shows ✓', async () => {
    await useTheoryStore.getState().markDone('mi-fa-sol');
    useTheoryStore.setState({ progress: {}, loaded: false });
    render(<TheoryScreen />);
    await screen.findByTestId('theory-continue', {}, SLOW);
    const lessonCard = screen.getAllByTestId('lesson-card').find((c) => c.dataset.slug === 'mi-fa-sol')!;
    expect(lessonCard.dataset.done).toBe('true');
    expect(lessonCard.textContent).toContain('✓');
    expect(lessonCard.textContent).toContain('Đã học xong');
  });

  it('reopening a finished lesson starts at step 0, and leaving mid-way keeps ✓', async () => {
    await useTheoryStore.getState().markDone('mi-fa-sol');
    const view = await openLesson();
    expect(stepIndex()).toBe(0);
    fireEvent.click(next());
    expect(stepIndex()).toBe(1);
    view.unmount();
    await waitFor(async () => {
      const stored = await useStorageStore.getState().db!.LessonProgress.get('mi-fa-sol');
      expect(stored?.currentStep).toBe(1);
      expect(stored?.done).toBe(true);
    });
    useTheoryStore.setState({ progress: {}, loaded: false });
    render(<TheoryScreen />);
    await screen.findByTestId('theory-continue', {}, SLOW);
    const lessonCard = screen.getAllByTestId('lesson-card').find((c) => c.dataset.slug === 'mi-fa-sol')!;
    expect(lessonCard.dataset.done).toBe('true');
    expect(lessonCard.textContent).toContain('✓');
  });

  it('the fingering and target follow the active flute (sáo Fa: written E4 → E6)', async () => {
    await withFlute('F');
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    // Sáo Fa has no E5, so the whole step moves up two octaves: E4 → E6 (88).
    expect(screen.getByTestId('lesson-fingering').dataset.midi).toBe('88');
    expect(screen.getByTestId('lesson-shift-note').textContent).toBe('Trên sáo này, nốt kêu cao hơn nốt viết trên khuông hai quãng tám — vẫn là nốt đó.');
    fireEvent.click(screen.getByTestId('lesson-mic-start'));
    await screen.findByText('Mình đang nghe…', {}, SLOW);
    act(() => fake.hold(76, 400)); // an octave below the shifted target
    expect(screen.getByTestId('play-feedback').textContent).toContain('↓8');
    act(() => fake.rest(200));
    act(() => fake.hold(88, 400));
    expect(screen.getByTestId('play-feedback').dataset.state).toBe('correct');
  });

  it('no flute profile: play steps can only be answered by choice', async () => {
    await openLesson();
    fireEvent.click(next());
    solveChoose();
    expect(screen.getByTestId('play-step').dataset.mode).toBe('choose');
  });

  it('unknown slug: "Bài học không tồn tại" with a link back to Theory', async () => {
    render(<LessonScreen params={{ slug: 'nope' }} />);
    const card = await screen.findByTestId('lesson-not-found', {}, SLOW);
    expect(card.dataset.code).toBe('content.schema');
    expect(card.textContent).toContain('Bài học không tồn tại');
    expect(within(card).getByRole('link').getAttribute('href')).toBe('#/theory');
  });

  it('suppresses the update banner while a lesson is open', async () => {
    usePwaStore.setState({ needRefresh: true });
    const view = await openLesson();
    expect(selectShowUpdateBanner(usePwaStore.getState())).toBe(false);
    view.unmount();
    expect(selectShowUpdateBanner(usePwaStore.getState())).toBe(true);
  });
});

describe('Gõ nhịp (test-only fixture lesson)', () => {
  it('marks each tap early / on time / late after the count-in (with the tap offset), then summarises and offers a retry', async () => {
    // Taps land 150 ms late on this device; align() moves them back.
    const offset = 0.15;
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, device: { ...DEFAULT_SETTINGS.device, tapOffsetMs: offset * 1000 } } });
    await openLesson('tap-drill');
    fireEvent.click(next());
    expect(player().dataset.stepType).toBe('tap');
    expect(next().disabled).toBe(true);
    fireEvent.click(screen.getByTestId('tap-start'));
    await waitFor(() => expect(screen.getByTestId('tap-step').dataset.phase).toBe('countIn'));
    const t0 = 2; // one bar of 2 beats at 60 bpm
    act(() => h.patterns[0].onBeat(0, true));
    expect(screen.getByTestId('tap-step').dataset.phase).toBe('running');
    // Raw 0.18 s after the onset (late at ±167 ms): on time only once the 150 ms offset is applied.
    h.clock = t0 + offset + 0.03;
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    h.clock = t0 + offset + 1.3;
    fireEvent.pointerDown(screen.getByTestId('rhythm-pad'));
    h.clock = t0 + offset + 2 - 0.4;
    fireEvent.pointerDown(screen.getByTestId('rhythm-pad'));
    const marks = screen.getByTestId('tap-marks');
    expect(marks.textContent).toBe('✓Đúng nhịp»Muộn«Sớm');
    h.clock = t0 + 10;
    await waitFor(() => expect(screen.getByTestId('tap-summary').textContent).toBe('Đúng nhịp 1/4 lần gõ.'));
    expect(next().disabled).toBe(false);
    expect(screen.getByTestId('tap-start').textContent).toBe('Gõ lại');

    // Gõ lại: empty marks, graded against the new run (count-in from the new clock).
    h.clock = 20;
    fireEvent.click(screen.getByTestId('tap-start'));
    await waitFor(() => expect(h.patterns).toHaveLength(2));
    await waitFor(() => expect(screen.getByTestId('tap-step').dataset.phase).toBe('countIn'));
    expect(screen.getByTestId('tap-marks').textContent).toBe('');
    expect(screen.queryByTestId('tap-summary')).toBeNull();
    act(() => h.patterns[1].onBeat(0, true));
    h.clock = 22 + offset; // the new run's first onset (t0 = 20 + one bar)
    fireEvent.pointerDown(screen.getByTestId('rhythm-pad'));
    expect(screen.getByTestId('tap-marks').textContent).toBe('✓Đúng nhịp');
  });

  it('leaving while the count-in is still starting stops that run and never solves the step', async () => {
    let resolve!: (run: { t0: number; stop: () => void }) => void;
    const stop = vi.fn();
    vi.mocked(lessonAudio.startPattern).mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const view = await openLesson('tap-drill');
    fireEvent.click(next());
    fireEvent.click(screen.getByTestId('tap-start'));
    expect(lessonAudio.startPattern).toHaveBeenCalledTimes(1);
    view.unmount();
    await act(async () => resolve({ t0: 2, stop }));
    expect(stop).toHaveBeenCalledTimes(1);
    h.clock = 100;
    await act(() => new Promise((r) => setTimeout(r, 250)));
    // The step was never solved: progress stays at the tap step, not done.
    const stored = await useStorageStore.getState().db!.LessonProgress.get('tap-drill');
    expect(stored?.done).toBe(false);
    expect(stored?.currentStep).toBe(1);
  });
});

/** The ten bundled lessons (story 13), in suggested order. */
const BUNDLED = [
  'khuong-nhac-khoa-sol',
  'mi-fa-sol',
  'ten-not-quang-tam',
  'not-den-not-trang',
  'dem-phach',
  'not-moc-don-dau-lang',
  'dau-thang-dau-giang',
  'tong-sao',
  'bang-bam-nua-lo',
  'lay-luyen-vuot-rung',
];

async function lessonData(slug: string): Promise<Lesson> {
  const r = await lessonBySlug(slug);
  if (!r.ok) throw new Error(`missing lesson ${slug}`);
  return r.value;
}

const pick = (k: number) => fireEvent.click(screen.getAllByTestId('quiz-option')[k]);

/** Answers the current step the way a learner without a mic would, leaving Tiếp enabled. */
async function solveStep(step: LessonStep) {
  switch (step.type) {
    case 'explain':
      return;
    case 'choose':
      pick(step.answer);
      return;
    case 'listen':
      fireEvent.click(screen.getByTestId('listen-play'));
      pick(step.answer);
      return;
    case 'play':
      if (screen.getByTestId('play-step').dataset.mode === 'mic') {
        fireEvent.click(screen.getByTestId('lesson-mic-start'));
        await waitFor(() => expect(screen.getByTestId('play-step').dataset.mode).toBe('choose'));
      }
      expect(screen.getByTestId('mic-note')).toBeTruthy();
      for (const target of step.targets) pick(step.fallbackChoices.indexOf(target));
      return;
    case 'tap': {
      const before = h.patterns.length;
      fireEvent.click(screen.getByTestId('tap-start'));
      await waitFor(() => expect(h.patterns).toHaveLength(before + 1));
      await waitFor(() => expect(screen.getByTestId('tap-step').dataset.phase).toBe('countIn'));
      act(() => h.patterns[before].onBeat(0, true));
      h.clock += 1000; // the run ends with no taps; the step is still solved (no penalty)
      await waitFor(() => expect(next().disabled).toBe(false), SLOW);
      return;
    }
  }
}

/** Solves and leaves steps 0 … n−1, landing on step n. */
async function advanceTo(lesson: Lesson, n: number) {
  for (let i = 0; i < n; i++) {
    expect(stepIndex()).toBe(i);
    await solveStep(lesson.steps[i]);
    expect(next().disabled).toBe(false);
    fireEvent.click(next());
  }
}

describe('Remaining Nhạc lý lessons (story 13)', () => {
  it.each(BUNDLED)('mic denied: "%s" runs end to end and ends marked done', async (slug) => {
    await withFlute();
    fake.deny();
    const lesson = await lessonData(slug);
    await openLesson(slug);
    await advanceTo(lesson, lesson.steps.length);
    expect(screen.getByTestId('lesson-done')).toBeTruthy();
    if (lesson.practiceSong) expect(screen.getByTestId('lesson-practice-link')).toBeTruthy();
    await waitFor(() => expect(useTheoryStore.getState().progress[slug]?.done).toBe(true));
  });

  it('timed listen: a rest and per-note beats reach playNotes at the step tempo (sáo Rê: one octave up)', async () => {
    await withFlute('D');
    const lesson = await lessonData('not-moc-don-dau-lang');
    const at = lesson.steps.findIndex((s) => s.type === 'listen' && s.sound.includes(null));
    await openLesson('not-moc-don-dau-lang');
    await advanceTo(lesson, at);
    fireEvent.click(screen.getByTestId('listen-play'));
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith([79, 79, null, 79], { beats: [1, 1, 1, 1], bpm: 80 });
    // Replay repeats the same timed sample.
    fireEvent.click(screen.getByTestId('listen-play'));
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith([79, 79, null, 79], { beats: [1, 1, 1, 1], bpm: 80 });
  });

  it('luyến: the legato listen step asks for legato playback, the detached one does not', async () => {
    await withFlute('D');
    const lesson = await lessonData('lay-luyen-vuot-rung');
    const legato = lesson.steps.findIndex((s) => s.type === 'listen' && s.promptKey === 'lesson.layLuyenVuotRung.hearLegato.prompt');
    await openLesson('lay-luyen-vuot-rung');
    await advanceTo(lesson, legato);
    fireEvent.click(screen.getByTestId('listen-play'));
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith([79, 81, 83], { beats: [1, 1, 1], bpm: 80, legato: true });
    pick((lesson.steps[legato] as { answer: number }).answer);
    fireEvent.click(next());
    fireEvent.click(screen.getByTestId('listen-play'));
    // Same melody, detached by explicit rests.
    expect(lessonAudio.playNotes).toHaveBeenLastCalledWith([79, null, 81, null, 83], { beats: [0.75, 0.25, 0.75, 0.25, 1], bpm: 80 });
  });

  it('flat spelling: the staff draws B♭ with ♭ and the names read Si♭, whatever the sharp setting', async () => {
    const lesson = await lessonData('dau-thang-dau-giang');
    const flatOf = () => document.querySelector('.mini-staff g[data-midi="70"] [data-accidental]')?.textContent;
    const explain = lesson.steps.findIndex((s) => s.type === 'explain' && s.spelling === 'flat');
    const at = lesson.steps.findIndex((s) => s.type === 'choose' && s.spelling === 'flat');
    const listen = lesson.steps.findIndex((s) => s.type === 'listen' && s.spelling === 'flat');
    await openLesson('dau-thang-dau-giang');
    await advanceTo(lesson, explain);
    expect(flatOf()).toBe('♭');
    expect(screen.getAllByTestId('mini-staff-name').map((n) => n.textContent)).toEqual(['Si', 'Si♭']);
    fireEvent.click(next());
    expect(stepIndex()).toBe(at);
    expect(flatOf()).toBe('♭');
    expect(screen.getAllByTestId('quiz-option').map((b) => b.textContent?.slice(1))).toEqual(['La', 'Si♭', 'Si']);
    // The listen step's staff, shown once answered, keeps the step's flat spelling.
    await solveStep(lesson.steps[at]);
    fireEvent.click(next());
    expect(stepIndex()).toBe(listen);
    await solveStep(lesson.steps[listen]);
    expect(flatOf()).toBe('♭');
    expect(screen.getAllByTestId('mini-staff-name').map((n) => n.textContent)).toEqual(['Si', 'Si♭']);
  });

  it('sharp spelling overrides a flat naming setting: the Fa♯ play step reads Fa♯', async () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, naming: { ...DEFAULT_SETTINGS.naming, accidentals: 'flat' } } });
    await withFlute('D');
    const lesson = await lessonData('dau-thang-dau-giang');
    const at = lesson.steps.findIndex((s) => s.type === 'play' && s.spelling === 'sharp');
    await openLesson('dau-thang-dau-giang');
    await advanceTo(lesson, at);
    expect(screen.getByTestId('play-step').dataset.mode).toBe('mic');
    expect(screen.getByText('Nốt cần thổi: Fa♯')).toBeTruthy();
    expect(document.querySelector('.mini-staff g[data-midi="66"] [data-accidental]')?.textContent).toBe('♯');
  });

  it('flat spelling in letter names reads B♭', async () => {
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, naming: { ...DEFAULT_SETTINGS.naming, style: 'letter' } } });
    const lesson = await lessonData('dau-thang-dau-giang');
    const at = lesson.steps.findIndex((s) => s.type === 'choose' && s.spelling === 'flat');
    await openLesson('dau-thang-dau-giang');
    await advanceTo(lesson, at);
    expect(screen.getAllByTestId('quiz-option').map((b) => b.textContent?.slice(1))).toEqual(['A', 'B♭', 'B']);
  });

  it.each(['F', 'G'])('sáo %s: the tông lesson play step opens in mic mode with a fingering (order and intervals: content test)', async (tong) => {
    await withFlute(tong);
    const lesson = await lessonData('tong-sao');
    const at = lesson.steps.findIndex((s) => s.type === 'play');
    await openLesson('tong-sao');
    await advanceTo(lesson, at);
    expect(screen.getByTestId('play-step').dataset.mode).toBe('mic');
    expect(screen.getByTestId('lesson-fingering')).toBeTruthy();
  });
});
