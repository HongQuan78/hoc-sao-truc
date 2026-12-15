import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot } from '../../app/practice';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, transport, useTransportStore } from '../../app/transport';
import { DEFAULT_SETTINGS, type NoteResult, type NoteState, type PracticeMode } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
import { SongScreen } from './SongScreen';

/** The renderer is mocked at the adapter boundary: jsdom can't lay a sheet out. */
const renderer = vi.hoisted(() => ({
  render: vi.fn(),
  noteAtPoint: vi.fn(),
  elementFor: vi.fn(),
  create: vi.fn(),
}));

vi.mock('../../adapters/audio/voices', () => ({
  createVoices: async () => ({ ok: true, value: { playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() } }),
}));

vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: (...args: unknown[]) => renderer.create(...args),
}));

let counter = 0;

beforeEach(async () => {
  renderer.render.mockImplementation(async () => ({ ok: true, value: undefined }));
  renderer.noteAtPoint.mockReturnValue(null);
  renderer.elementFor.mockReturnValue(null);
  renderer.create.mockImplementation(async () => ({
    ok: true,
    value: {
      render: renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: renderer.elementFor,
      measureElementFor: () => null,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: renderer.noteAtPoint,
      drawnNotes: () => [],
      dispose: vi.fn(),
    },
  }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  await bootStorage(`why-hint-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});

async function openSong() {
  render(<SongScreen params={{ id: 'starter:trong-com' }} />);
  await waitFor(() => expect(useTransportStore.getState().songStatus).toBe('ready'));
  await waitFor(() => expect(renderer.render).toHaveBeenCalled());
}

const row = (noteKey: string, state: NoteState, expectedMidi: number, measuredMidi: number | null, centsFromTarget: number | null = 0): NoteResult => ({
  sessionId: 'r',
  noteKey,
  measureIndex: Number(noteKey.split(':')[0]),
  expectedMidi,
  measuredMidi,
  centsFromTarget,
  state,
  onsetMs: null,
});

/** A finished Chờ run on sáo Rê with these rows (in play order). */
function seedRun(rows: NoteResult[], mode: PracticeMode = 'wait') {
  const snapshot: RunSnapshot = {
    mode,
    profile: useProfileStore.getState().profiles[0],
    scoring: DEFAULT_SCORING_CONFIG,
    transpose: 0,
    tempoPct: 100,
    abSection: null,
    offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
  };
  act(() =>
    usePracticeStore.setState({
      runId: 'r',
      status: 'finished',
      snapshot,
      noteKeys: rows.map((r) => r.noteKey),
      results: Object.fromEntries(rows.map((r) => [r.noteKey, r])),
    }),
  );
}

const tap = (key: string) => {
  renderer.noteAtPoint.mockReturnValue(key);
  fireEvent.click(screen.getByTestId('sheet-stage'));
};
const hint = () => screen.queryByRole('dialog', { name: 'Vì sao?' });

describe('"Vì sao?" hint (CAP-11, story 14)', () => {
  it('tapping a wrong note opens the hint: heard vs target, circled hole, tip and "Học thêm: Mi, Fa, Sol"; the cursor stays', async () => {
    await openSong();
    const [a, b] = ['0:0:0', '0:1:0'];
    // Sáo Rê: Mi (76) covers holes 1–5; Fa (77) only half-covers hole 5, so hole 5 is circled.
    seedRun([row(a, 'wrong', 76, 77.05, 5), row(b, 'correct', 74, 74)]);
    const seek = vi.spyOn(transport, 'seek');
    tap(a);
    const dlg = within(hint()!);
    expect(seek).not.toHaveBeenCalled();
    expect(dlg.getByTestId('why-hint-line').textContent).toBe('Bạn thổi Fa, bài cần Mi.');
    expect(dlg.getByText('Sai')).toBeTruthy(); // glyph + word, never colour only
    expect(dlg.getByText('✕')).toBeTruthy();
    const played = dlg.getByTestId('why-hint-played').querySelector('svg')!;
    const target = dlg.getByTestId('why-hint-target').querySelector('svg')!;
    expect(played.getAttribute('data-marked')).toBe('4');
    expect(target.getAttribute('data-marked')).toBe('4');
    expect(played.querySelectorAll('.fingering__mark')).toHaveLength(1);
    expect(dlg.getByText('Bạn thổi Fa')).toBeTruthy();
    expect(dlg.getByText('Bài cần Mi')).toBeTruthy();
    expect(dlg.getByTestId('why-hint-tip').textContent).toBe('Bạn đang bịt lỗ 5 ít hơn nốt này cần — bịt thêm (kín hoặc một nửa, như sơ đồ).');
    const link = await dlg.findByTestId('why-hint-learn');
    expect(link.textContent).toBe('Học thêm: Mi, Fa, Sol');
    expect(link.getAttribute('href')).toBe('#/lesson/mi-fa-sol');
    seek.mockRestore();
  });

  it('is a popover: a wrong-container header strip, where the note is, "Esc đóng"; the link is a link-button', async () => {
    await openSong();
    seedRun([row('0:0:0', 'correct', 74, 74), row('0:1:0', 'wrong', 76, 77.05, 5)]);
    tap('0:1:0');
    const pop = hint()!;
    expect(pop.className).toContain('why-hint-popover');
    const head = pop.querySelector('.popover__head')!;
    expect(head.textContent).toBe('Vì sao?Bạn thổi Fa, bài cần Mi.'); // the strip reads "Vì sao? Bạn thổi Fa, bài cần Mi."
    const dlg = within(pop);
    const bar = useTransportStore.getState().bars.find((b) => b.measureIndex === 0)!.measureLabel;
    expect(dlg.getByTestId('why-hint-where').textContent).toBe(`Ô ${bar} · nốt 2`);
    expect(dlg.getByText('Esc')).toBeTruthy();
    expect((await dlg.findByTestId('why-hint-learn')).className).toContain('button--link');
  });

  it('"Ô x · nốt n" counts within the note\'s own pass', async () => {
    await openSong();
    seedRun([row('0:0:0', 'correct', 74, 74), row('0:1:0', 'correct', 74, 74), row('0:0:1', 'correct', 74, 74), row('0:1:1', 'wrong', 76, 77)]);
    tap('0:1:1');
    const bar = useTransportStore.getState().bars.find((b) => b.measureIndex === 0)!.measureLabel;
    expect(within(hint()!).getByTestId('why-hint-where').textContent).toBe(`Ô ${bar} · nốt 2`);
  });

  it('V anchors to a visible cursor: below it, its top from the cursor rect', async () => {
    await openSong();
    const first = transport.currentNote()!;
    seedRun([row(first.noteKey, 'wrong', first.midi, first.midi + 1)]);
    const cursor = screen.getByTestId('sheet-cursor');
    cursor.hidden = false;
    cursor.getBoundingClientRect = () => ({ left: 300, right: 303, top: 200, bottom: 260, width: 3, height: 60, x: 300, y: 200, toJSON: () => ({}) }) as DOMRect;
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()!.getAttribute('data-placement')).toBe('below');
    expect(hint()!.style.top).toBe('270px');
  });

  it('after a tap (nothing focused) closing returns focus to the sheet', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    (document.activeElement as HTMLElement | null)?.blur();
    tap('0:0:0');
    expect(hint()!.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(hint()).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('main'));
  });

  it('anchors under the tapped note; near the bottom it flips above; with no element it is centred', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    const note = document.createElement('span');
    document.body.appendChild(note);
    const at = (top: number) => {
      note.getBoundingClientRect = () => ({ left: 400, right: 420, top, bottom: top + 30, width: 20, height: 30, x: 400, y: top, toJSON: () => ({}) }) as DOMRect;
    };
    renderer.elementFor.mockImplementation((key: string) => (key === '0:0:0' ? note : null));
    at(100);
    tap('0:0:0');
    expect(renderer.elementFor).toHaveBeenCalledWith('0:0:0');
    expect(hint()!.getAttribute('data-placement')).toBe('below');
    expect(hint()!.style.top).toBe('140px');
    fireEvent.keyDown(document, { key: 'Escape' });

    at(window.innerHeight - 40);
    tap('0:0:0');
    expect(hint()!.getAttribute('data-placement')).toBe('above');
    fireEvent.keyDown(document, { key: 'Escape' });

    renderer.elementFor.mockReturnValue(null);
    tap('0:0:0');
    expect(hint()!.getAttribute('data-placement')).toBe('center');
    note.remove();
  });

  it('a correct note, or one with no result, still seeks', async () => {
    await openSong();
    const first = transport.currentNote()!;
    seedRun([row(first.noteKey, 'correct', first.midi, first.midi)]);
    const seek = vi.spyOn(transport, 'seek');
    tap(first.noteKey);
    expect(seek).toHaveBeenCalledWith(first.noteKey);
    tap('99:0:0');
    expect(seek).toHaveBeenCalledWith('99:0:0');
    expect(hint()).toBeNull();
    seek.mockRestore();
  });

  it.each([
    ['missed', row('0:0:0', 'missed', 76, null, null), 'Mình chưa nghe thấy nốt này, bài cần Mi.', 'Học thêm: Nốt đen & nốt trắng', false],
    ['offpitch', row('0:0:0', 'offpitch', 76, 76.22, 22), 'Bài cần Mi — bạn thổi hơi cao một chút.', 'Học thêm: Bảng bấm & bịt nửa lỗ', false],
    ['octave', row('0:0:0', 'octave', 76, 88.02, 2), 'Đúng tên nốt Mi, nhưng bạn thổi cao một quãng tám.', 'Học thêm: Đô Rê Mi ↔ C D E & quãng tám', true],
  ] as const)('every non-green state has a hint with a working lesson link: %s', async (_s, r, line, learn, played) => {
    await openSong();
    seedRun([r]);
    tap(r.noteKey);
    const dlg = within(hint()!);
    expect(dlg.getByTestId('why-hint-line').textContent).toBe(line);
    expect(dlg.getByTestId('why-hint-tip').textContent).toBeTruthy();
    expect(dlg.getByTestId('why-hint-target')).toBeTruthy();
    expect(dlg.queryByTestId('why-hint-played') !== null).toBe(played);
    const link = await dlg.findByTestId('why-hint-learn');
    expect(link.textContent).toBe(learn);
    expect(link.getAttribute('href')).toMatch(/^#\/lesson\/[a-z-]+$/);
  });

  it('a heard note outside the flute: the played side says so', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 60)]);
    tap('0:0:0');
    const dlg = within(hint()!);
    expect(dlg.getByTestId('why-hint-out-of-range').textContent).toBe('Nốt Đô nằm ngoài tầm của sáo này.');
    expect(dlg.queryByTestId('why-hint-played')).toBeNull();
  });

  it('V opens the hint for the cursor note when stopped; no-op on a green note or while playing', async () => {
    await openSong();
    const first = transport.currentNote()!;
    expect(useTransportStore.getState().currentNoteKey).toBe(first.noteKey);
    seedRun([row(first.noteKey, 'correct', first.midi, first.midi)]);
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()).toBeNull();

    seedRun([row(first.noteKey, 'wrong', first.midi, first.midi + 1)]);
    act(() => useTransportStore.setState({ playing: true }));
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()).toBeNull();
    act(() => useTransportStore.setState({ playing: false }));
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()).toBeTruthy();
    // The cursor is hidden here (no layout), so the popover falls back to the centre.
    expect(hint()!.getAttribute('data-placement')).toBe('center');
  });

  it('V is a no-op while another dialog (the headphone hint) is open, even with focus on body', async () => {
    await openSong();
    const first = transport.currentNote()!;
    seedRun([row(first.noteKey, 'wrong', first.midi, first.midi + 1)]);
    act(() => usePracticeStore.setState({ headphoneHint: true }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()).toBeNull();
  });

  it('Esc, ✕ and a click outside close it', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    tap('0:0:0');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(hint()).toBeNull();

    tap('0:0:0');
    fireEvent.click(within(hint()!).getByText('Bạn thổi Fa, bài cần Mi.'));
    expect(hint()).toBeTruthy(); // a tap inside keeps it
    fireEvent.click(screen.getByTestId('why-hint-backdrop'));
    expect(hint()).toBeNull();

    tap('0:0:0');
    fireEvent.click(within(hint()!).getByRole('button', { name: 'Đóng gợi ý' }));
    expect(hint()).toBeNull();
  });

  it('never stacks with Results: it closes when the sheet opens, and does not open over it', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    tap('0:0:0');
    expect(hint()).toBeTruthy();
    const metrics = runMetrics(1, Object.values(usePracticeStore.getState().results));
    act(() =>
      usePracticeStore.setState({
        sheetOpen: true,
        summary: { runId: 'r', mode: 'wait', metrics, bars: [], abSection: null, verdict: null, saveError: null },
      }),
    );
    expect(hint()).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Kết quả' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'v' });
    expect(hint()).toBeNull();
  });

  it('a new run clears the hint (its note loses its result)', async () => {
    await openSong();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    tap('0:0:0');
    expect(hint()).toBeTruthy();
    act(() => usePracticeStore.setState({ results: {}, noteKeys: [], status: 'running' }));
    expect(hint()).toBeNull();
    seedRun([row('0:0:0', 'wrong', 76, 77)]);
    expect(hint()).toBeNull(); // never reopens by itself
  });
});

describe('Results "Học thêm: Đếm phách" (story 14)', () => {
  const summaryWith = (mode: PracticeMode, onsets: (number | null)[]) => {
    const rows = onsets.map((onsetMs, i) => ({ ...row(`0:${i}:0`, 'correct', 74, 74), onsetMs }));
    return { runId: 'r', mode, metrics: runMetrics(rows.length, rows, 100), bars: [], abSection: null, verdict: null, saveError: null };
  };

  it('a Theo nhịp run below 70% on time links to #/lesson/dem-phach', async () => {
    await openSong();
    const summary = summaryWith('tempo', [0, 0, 400, 400]); // 50%
    expect(summary.metrics.pctOnTime).toBe(50);
    act(() => usePracticeStore.setState({ sheetOpen: true, summary }));
    const dlg = within(screen.getByRole('dialog', { name: 'Kết quả' }));
    const link = await dlg.findByTestId('results-learn');
    expect(link.textContent).toContain('Học thêm: Đếm phách');
    expect(link.getAttribute('href')).toBe('#/lesson/dem-phach');
  });

  it.each([
    ['at 75% on time', 'tempo', [0, 0, 0, 400]],
    ['after a Chờ run (no timing)', 'wait', [null, null]],
  ] as const)('shows no link %s', async (_name, mode, onsets) => {
    await openSong();
    act(() => usePracticeStore.setState({ sheetOpen: true, summary: summaryWith(mode, [...onsets]) }));
    const dlg = within(screen.getByRole('dialog', { name: 'Kết quả' }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(dlg.queryByTestId('results-learn')).toBeNull();
  });
});
