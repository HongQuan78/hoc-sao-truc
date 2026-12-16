import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore, type RunSnapshot, type RunSummary } from '../../app/practice';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from '../../app/transport';
import { DEFAULT_SETTINGS, type AbSection, type NoteResult, type NoteState, type PracticeMode } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, mostMissedBars, runMetrics, type Verdict } from '../../core/scoring';
import { SongScreen } from './SongScreen';

/** Results layout (story 30), with the renderer mocked at the adapter boundary. */
vi.mock('../../adapters/audio/voices', () => ({
  createVoices: async () => ({ ok: true, value: { playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() } }),
}));
const renderer = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: async () => ({
    ok: true,
    value: {
      render: renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: () => null,
      measureElementFor: () => null,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: () => null,
      drawnNotes: () => [],
      dispose: vi.fn(),
    },
  }),
}));

let counter = 0;
beforeEach(async () => {
  renderer.render.mockImplementation(async () => ({ ok: true, value: undefined }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  await bootStorage(`results-sheet-test-${++counter}`);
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
  onsetMs: state === 'missed' ? null : 0,
});

type RunOptions = { mode?: PracticeMode; verdict?: Verdict | null; abSection?: AbSection | null; tempoPct?: number; keepResults?: boolean };

/** Publishes a finished run with these rows and opens Results. */
function showRun(rows: NoteResult[], { mode = 'wait', verdict = { kind: 'first' }, abSection = null, tempoPct = 100, keepResults = true }: RunOptions = {}) {
  const snapshot: RunSnapshot = {
    mode,
    profile: useProfileStore.getState().profiles[0],
    scoring: DEFAULT_SCORING_CONFIG,
    transpose: 0,
    tempoPct,
    abSection,
    offsets: { micOffsetMs: 0, tapOffsetMs: 0 },
  };
  const notes = rows.map((r) => {
    const [m, beat, pass] = r.noteKey.split(':').map(Number);
    return { noteKey: r.noteKey, measureIndex: m, passIndex: pass, beatInMeasure: beat, measureLabel: String(m + 1), midi: r.expectedMidi } as never;
  });
  const summary: RunSummary = {
    runId: 'r',
    mode,
    metrics: runMetrics(rows.length, rows, mode === 'tempo' ? tempoPct : undefined),
    bars: mostMissedBars(notes, rows),
    abSection,
    verdict,
    saveError: null,
  };
  act(() =>
    usePracticeStore.setState({
      runId: 'r',
      status: 'finished',
      snapshot,
      noteKeys: keepResults ? rows.map((r) => r.noteKey) : [],
      results: keepResults ? Object.fromEntries(rows.map((r) => [r.noteKey, r])) : {},
      summary,
      sheetOpen: true,
    }),
  );
  return within(screen.getByRole('dialog', { name: 'Kết quả' }));
}

describe('Results sheet (story 30)', () => {
  it('a bar card: thumbnail with the misses tinted, "sai x trên y nốt", at most two detail lines, misses first', async () => {
    await openSong();
    const dlg = showRun([
      row('0:0:0', 'offpitch', 76, 76.24, 24),
      row('0:1:0', 'wrong', 76, 74.02, 2),
      row('0:2:0', 'correct', 74, 74),
      row('0:3:0', 'missed', 78, null, null),
    ]);
    const card = within(dlg.getByTestId('results-bar'));
    expect(card.getByText('sai 2 trên 4 nốt')).toBeTruthy();
    const thumb = card.getByTestId('results-bar-thumb');
    expect(thumb.querySelectorAll('.mini-staff__note')).toHaveLength(4);
    expect(thumb.querySelectorAll('.mini-staff__note--wrong')).toHaveLength(2);
    expect(thumb.querySelectorAll('.mini-staff__note--offpitch')).toHaveLength(1);
    expect(thumb.querySelectorAll('.mini-staff__note--correct')).toHaveLength(0); // right notes stay ink
    const lines = card.getAllByTestId('results-bar-detail').map((e) => e.textContent);
    expect(lines).toEqual(['✕thổi Rê thay Mi', '✕chưa nghe thấy Fa♯']);
    await act(async () => fireEvent.click(card.getByRole('button', { name: 'Luyện lại ô nhịp 1' })));
    expect(screen.queryByRole('dialog', { name: 'Kết quả' })).toBeNull();
    expect(useTransportStore.getState().loop).not.toBeNull();
  });

  it('the same bar on two passes: each card shows only its own pass', async () => {
    await openSong();
    const dlg = showRun([
      row('0:0:0', 'wrong', 76, 74.02, 2),
      row('0:1:0', 'wrong', 76, 74.02, 2),
      row('0:0:1', 'missed', 78, null, null),
      row('0:1:1', 'correct', 74, 74),
    ]);
    const cards = dlg.getAllByTestId('results-bar');
    expect(cards).toHaveLength(2);
    const [pass0, pass1] = cards.map((c) => within(c));
    expect(pass0.getAllByTestId('results-bar-detail').map((e) => e.textContent)).toEqual(['✕thổi Rê thay Mi', '✕thổi Rê thay Mi']);
    expect(pass1.getByText('sai 1 trên 2 nốt')).toBeTruthy();
    expect(pass1.getAllByTestId('results-bar-detail').map((e) => e.textContent)).toEqual(['✕chưa nghe thấy Fa♯']);
    const thumb = pass1.getByTestId('results-bar-thumb');
    expect(thumb.querySelectorAll('.mini-staff__note')).toHaveLength(2);
    expect(thumb.querySelectorAll('.mini-staff__note--wrong')).toHaveLength(1);
  });

  it('after a loop pass the store holds the next pass: cards show counts only, and no tempo tag or on-time window is read from it', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'wrong', 76, 77), row('0:1:0', 'correct', 74, 74)], { mode: 'tempo', tempoPct: 90 });
    act(() =>
      usePracticeStore.setState((s) => ({
        runId: 'next',
        status: 'running',
        noteKeys: ['0:0:1'],
        results: { '0:0:1': { ...row('0:0:1', 'offpitch', 76, 76.3, 30) } },
        snapshot: { ...s.snapshot!, tempoPct: 50 },
      })),
    );
    const card = within(dlg.getByTestId('results-bar'));
    expect(card.getByText('sai 1 trên 2 nốt')).toBeTruthy();
    expect(card.queryByTestId('results-bar-thumb')).toBeNull();
    expect(card.queryByTestId('results-bar-detail')).toBeNull();
    const tags = within(dlg.getByTestId('results-tags'));
    expect(tags.queryByText(/^♩/)).toBeNull();
    expect(tags.queryByText(/%/)).toBeNull();
    expect(dlg.queryByText(/^vào nốt lệch không quá/)).toBeNull();
  });

  it('an off-pitch detail line names the cents; an octave line says so', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'octave', 76, 88, 0), row('0:1:0', 'offpitch', 78, 78.24, 24)]);
    const lines = within(dlg.getByTestId('results-bar')).getAllByTestId('results-bar-detail').map((e) => e.textContent);
    expect(lines).toEqual(['↑8Mi lệch một quãng tám', '∿Fa♯ phô +24c']);
  });

  it('without per-note results a card shows the counts only', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'wrong', 76, 77), row('0:1:0', 'correct', 74, 74)], { keepResults: false });
    const card = within(dlg.getByTestId('results-bar'));
    expect(card.getByText('sai 1 trên 2 nốt')).toBeTruthy();
    expect(card.queryByTestId('results-bar-thumb')).toBeNull();
    expect(card.queryByTestId('results-bar-detail')).toBeNull();
  });

  it('the hardest card is marked "khó nhất"; the others are not', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'wrong', 76, 77), row('0:1:0', 'wrong', 76, 77), row('1:0:0', 'wrong', 74, 76)]);
    const cards = dlg.getAllByTestId('results-bar');
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute('data-hardest')).toBe('true');
    expect(within(cards[0]).getByText('khó nhất')).toBeTruthy();
    expect(within(cards[1]).queryByText('khó nhất')).toBeNull();
  });

  it('Theo nhịp: tags show the tempo in BPM only (no %); Đúng nhịp has a value and the on-time window; no Chờ caption', async () => {
    await openSong();
    const bpm = useLibraryStore.getState().scores.find((s) => s.id === 'starter:trong-com')!.originalTempoBpm;
    const dlg = showRun([row('0:0:0', 'correct', 74, 74)], { mode: 'tempo', tempoPct: 90 });
    const tags = within(dlg.getByTestId('results-tags'));
    expect(tags.getByText('Theo nhịp')).toBeTruthy();
    expect(tags.getByText(`♩ ${Math.round((bpm * 90) / 100)}`)).toBeTruthy();
    expect(dlg.getByTestId('results-tags').textContent).not.toMatch(/%/);
    expect(dlg.getByTestId('results-ontime').textContent).toBe('100%');
    expect(dlg.getByText(`vào nốt lệch không quá ${Math.round(DEFAULT_SCORING_CONFIG.onTimeMs(90))} ms`)).toBeTruthy();
    expect(dlg.queryByText('Chế độ Chờ không chấm nhịp')).toBeNull();
  });

  it('Chờ: Đúng nhịp is "—" with "Chế độ Chờ không chấm nhịp"', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'correct', 74, 74)]);
    expect(dlg.getByTestId('results-ontime').textContent).toBe('—');
    expect(dlg.getByText('Chế độ Chờ không chấm nhịp')).toBeTruthy();
  });

  it('a looped run shows its section as the scope tag', async () => {
    await openSong();
    const bars = useTransportStore.getState().bars;
    const dlg = showRun([row('1:0:0', 'correct', 74, 74)], { abSection: { fromMeasure: 1, toMeasure: 2 } });
    expect(dlg.getByTestId('results-scope').textContent).toBe(`Ô ${bars[1].measureLabel}–${bars[2].measureLabel}`);
  });

  it('first run: "Lần đầu" line; personal best: badge, line and the ring rim; pending save: no saved note', async () => {
    await openSong();
    let dlg = showRun([row('0:0:0', 'correct', 74, 74)], { verdict: { kind: 'first' } });
    expect(dlg.getByTestId('results-verdict').textContent).toBe('Lần đầu — đây là điểm xuất phát của bạn.');
    expect(dlg.queryByTestId('results-best-badge')).toBeNull();
    expect(dlg.getByTestId('results-saved')).toBeTruthy();

    dlg = showRun([row('0:0:0', 'correct', 74, 74)], { verdict: { kind: 'best', previousBest: 50 } });
    expect(dlg.getByTestId('results-verdict').textContent).toBe('Tốt nhất từ trước tới giờ');
    expect(dlg.getByTestId('results-best-badge').textContent).toBe('Tốt nhất');
    expect(dlg.getByTestId('results-ring').querySelector('.results-ring__rim')).toBeTruthy();

    dlg = showRun([row('0:0:0', 'correct', 74, 74)], { verdict: null });
    expect(dlg.queryByTestId('results-verdict')).toBeNull();
    expect(dlg.queryByTestId('results-saved')).toBeNull();
  });

  it('the ring centre reads the % and "đúng nốt"', async () => {
    await openSong();
    const dlg = showRun([row('0:0:0', 'correct', 74, 74), row('0:1:0', 'wrong', 76, 77)]);
    const ring = dlg.getByRole('img', { name: 'Đúng 50% số nốt' });
    expect(ring.textContent).toBe('50%đúng nốt');
    expect(ring.querySelectorAll('.results-ring__seg')).toHaveLength(2);
  });
});
