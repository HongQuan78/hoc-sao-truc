import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_AUTH_STATE, useAuthStore } from '../../app/auth';
import { prepareImport } from '../../app/library/import';
import { createRunSaver, type FinishedRun } from '../../app/practice/save-run';
import { bootStorage } from '../../app/storage/boot';
import { splitLibrary, useLibraryStore, type StarterInfo } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useToastStore } from '../../app/toast';
import { DEFAULT_SETTINGS, type Score } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
import { buildMidi, THREE_TRACKS, type FixtureSong } from '../../test-fixtures/midi/build';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { ImportDialog } from './ImportDialog';
import { HIGHLIGHT_MS, LibraryScreen } from './LibraryScreen';
import { closeData, data, suspendData } from '../../app/data';

let counter = 0;
let dbName = '';
const repos = () => data.repos()!;
const storedScores = async () => {
  const r = await repos().scores.list();
  return r.ok ? r.value : [];
};
const storedPref = async (id: string) => {
  const r = await repos().songPrefs.list();
  return r.ok ? r.value.find((p) => p.scoreId === id) : undefined;
};
const storedScore = async (id: string) => {
  const r = await repos().scores.get(id);
  return r.ok ? r.value : null;
};

beforeEach(async () => {
  // Importing needs an account (story 40).
  useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedIn', user: { id: 'u', email: 'lan@example.com', name: 'Lan' } });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({
    scores: [],
    starters: {},
    prefs: {},
    loaded: false,
    importRequest: { open: false, file: null, nonce: 0 },
    lastImportedId: null,
  });
  useToastStore.setState({ queue: [], held: false });
  dbName = `library-ui-test-${++counter}`;
  await bootStorage(dbName);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useAuthStore.setState(INITIAL_AUTH_STATE);
  closeData();
  window.location.hash = '';
});

const cards = () => screen.queryAllByTestId('song-card');
const card = (title: string) => cards().find((c) => c.textContent?.includes(title))!;
const titleOf = (c: HTMLElement) => c.querySelector('.song-card__title')!.textContent;
/** Opens a card's ⋯ menu and returns its items. */
const openMenu = (c: HTMLElement) => {
  fireEvent.click(within(c).getByRole('button', { name: 'Tuỳ chọn khác' }));
  return within(c).getAllByRole('menuitem');
};
const toasts = () => useToastStore.getState().queue;

/** A two-bar melody in quarter notes; C5 is one note below a sáo Rê. */
const LOW_SONG = `<?xml version="1.0"?><score-partwise><work><work-title>Bài thấp</work-title></work><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<direction><sound tempo="80"/></direction>
${['C', 'D', 'E', 'F'].map((s) => `<note><pitch><step>${s}</step><octave>5</octave></pitch><duration>1</duration></note>`).join('')}
</measure><measure number="2">${['G', 'A', 'B', 'C'].map((s, i) => `<note><pitch><step>${s}</step><octave>${i === 3 ? 6 : 5}</octave></pitch><duration>1</duration></note>`).join('')}</measure></part></score-partwise>`;

async function openWith(file: File) {
  await act(async () => useLibraryStore.getState().openImport(file));
  render(<ImportDialog />);
}

const ONE_NOTE = {
  meta: { keyFifths: 0, timeSignature: { beats: 4, beatType: 4 }, tempoBpm: 100, noteCount: 1, lowestMidi: 74, highestMidi: 74 },
  notes: [{ noteKey: '0:0:0', measureIndex: 0, measureLabel: '1', beatInMeasure: 0, startBeat: 0, durationBeat: 1, passIndex: 0, midi: 74 }],
};
const saveOne = (title: string) =>
  useLibraryStore.getState().saveImport({ musicXml: '<score-partwise/>', meta: { ...ONE_NOTE.meta, title }, notes: ONE_NOTE.notes }, 0);

describe('Library screen (CAP-3)', () => {
  it('shows starter cards with origin, difficulty word and actions, and the empty "Bài của bạn" well', () => {
    render(<LibraryScreen />);
    expect(screen.getByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Bài mẫu' })).toBeTruthy();
    expect(cards()).toHaveLength(3);
    const trongCom = card('Trống cơm');
    // The whole card is one link named after the song; "Luyện bài" opens the same song.
    expect(within(trongCom).getByRole('link', { name: 'Trống cơm' }).getAttribute('href')).toBe('#/song/starter%3Atrong-com');
    expect(within(trongCom).getByRole('link', { name: 'Luyện bài' }).getAttribute('href')).toBe('#/song/starter%3Atrong-com');
    expect(within(trongCom).getByText('Dân ca quan họ Bắc Ninh')).toBeTruthy();
    expect(within(trongCom).getByText(/^(Dễ|Vừa|Khó)$/)).toBeTruthy();
    expect(within(trongCom).getByText('2/4')).toBeTruthy();
    // Starters can only be hidden.
    for (const c of cards()) expect(openMenu(c).map((i) => i.textContent)).toEqual(['Ẩn']);
    expect(screen.getByRole('heading', { name: 'Bài của bạn' })).toBeTruthy();
    const empty = screen.getByTestId('library-empty');
    expect(within(empty).getByText('Chưa có bài nào của bạn')).toBeTruthy();
    expect(within(empty).getByText('.musicxml')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Nhập bài khác/ })).toBeNull();
  });

  it('the empty well\'s "Nhập bài" opens the import dialog request', () => {
    render(<LibraryScreen />);
    fireEvent.click(within(screen.getByTestId('library-empty')).getByRole('button', { name: 'Nhập bài' }));
    expect(useLibraryStore.getState().importRequest).toMatchObject({ open: true, file: null });
  });

  it('a guest without songs is offered to sign in; songs from before accounts stay, and importing asks to sign in', async () => {
    act(() => useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedOut' }));
    render(<LibraryScreen />);
    const well = within(screen.getByTestId('library-guest'));
    expect(well.getByRole('heading', { name: 'Đăng nhập để lưu bài của bạn và mở trên mọi máy.' })).toBeTruthy();
    expect(well.getByRole('link', { name: 'Đăng nhập' }).getAttribute('href')).toBe('#/signin');
    expect(screen.queryByTestId('library-empty')).toBeNull();
    expect(cards()).toHaveLength(3);

    const old: Score = { id: 'old', title: 'Bài cũ', source: 'musicxml', musicXml: '<score-partwise/>', transpose: 0, originalTempoBpm: 80, timeSignature: { beats: 2, beatType: 4 }, keyFifths: 0, importedAt: 1 };
    act(() => useLibraryStore.setState((s) => ({ scores: [...s.scores, old] })));
    expect(screen.queryByTestId('library-guest')).toBeNull();
    expect(card('Bài cũ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Nhập bài khác/ }));
    expect(useLibraryStore.getState().importRequest.open).toBe(false);
    expect(useAuthStore.getState().prompt).toBe('import');
  });

  it('the ⋯ menu never opens the song', () => {
    render(<LibraryScreen />);
    window.location.hash = '#/library';
    const c = card('Trống cơm');
    const items = openMenu(c);
    expect(items).toHaveLength(1);
    expect(window.location.hash).toBe('#/library');
    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(within(c).queryByRole('menu')).toBeNull();
    expect(window.location.hash).toBe('#/library');
  });

  it('shows card skeletons after 150ms while loading and keeps them at least 300ms', async () => {
    useLibraryStore.setState({ loaded: false });
    render(<LibraryScreen />);
    expect(screen.queryByTestId('library-skeleton')).toBeNull();
    expect(cards()).toHaveLength(0);
    expect(await screen.findByTestId('library-skeleton')).toBeTruthy();
    expect(screen.getByTestId('library-skeleton').querySelectorAll('.song-card-skeleton')).toHaveLength(8);
    act(() => useLibraryStore.setState({ loaded: true }));
    expect(screen.getByTestId('library-skeleton')).toBeTruthy();
    await waitFor(() => expect(cards()).toHaveLength(3));
    expect(screen.queryByTestId('library-skeleton')).toBeNull();
  });

  it('imports newest first with a "Nhập bài khác" tile; "Xoá" asks in a dialog (focus on Huỷ) before deleting', async () => {
    await saveOne('Bài cũ');
    await new Promise((r) => setTimeout(r, 5));
    await saveOne('Bài mới');
    render(<LibraryScreen />);
    const titles = cards().map(titleOf);
    expect(titles.indexOf('Bài mới')).toBe(3);
    expect(titles.indexOf('Bài cũ')).toBe(4);
    expect(within(card('Bài mới')).getByText('Đã nhập · MusicXML')).toBeTruthy();
    expect(screen.queryByTestId('library-empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Nhập bài khác/ }));
    expect(useLibraryStore.getState().importRequest.open).toBe(true);

    expect(openMenu(card('Bài cũ')).map((i) => i.textContent)).toEqual(['Xoá']);
    fireEvent.click(within(card('Bài cũ')).getByRole('menuitem', { name: 'Xoá' }));
    const dialog = screen.getByRole('dialog', { name: 'Xoá “Bài cũ” khỏi thư viện?' });
    expect(within(dialog).getByText(/Lịch sử luyện tập của bài này cũng sẽ bị xoá/)).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Huỷ' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(cards()).toHaveLength(5);

    openMenu(card('Bài cũ'));
    fireEvent.click(within(card('Bài cũ')).getByRole('menuitem', { name: 'Xoá' }));
    await act(async () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' })));
    await waitFor(() => expect(cards()).toHaveLength(4));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await storedScores()).map((s) => s.title)).not.toContain('Bài cũ');
    // Focus moves to the section rather than falling to <body>.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Bài của bạn' })));
  });

  it('a failed delete shows an error toast and keeps the card', async () => {
    await saveOne('Bài giữ');
    render(<LibraryScreen />);
    openMenu(card('Bài giữ'));
    fireEvent.click(within(card('Bài giữ')).getByRole('menuitem', { name: 'Xoá' }));
    const restore = suspendData();
    await act(async () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' })));
    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(`${toasts()[0].message} ${toasts()[0].detail}`).toBe('Chưa lưu được. Hãy thử lại. Nếu vẫn chưa được, bạn tải lại trang nhé.');
    expect(toasts()[0].sticky).toBe(true);
    expect(toasts()[0].action?.label).toBe('Thử lại');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(card('Bài giữ')).toBeTruthy();
    restore();
    // "Thử lại" runs the delete again: it succeeds now, the card goes and so does the toast.
    await act(async () => toasts()[0].action!.run());
    await waitFor(() => expect(screen.queryByText('Bài giữ')).toBeNull());
    await waitFor(() => expect(toasts()).toHaveLength(0));
    expect((await storedScores()).map((s) => s.title)).not.toContain('Bài giữ');
  });

  it('the card saved last scrolls into view with a highlight, once, cleared after HIGHLIGHT_MS', async () => {
    const scrolled: Element[] = [];
    const scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await saveOne('Bài vừa nhập');
      expect(useLibraryStore.getState().lastImportedId).toBeTruthy();
      render(<LibraryScreen />);
      await waitFor(() => expect(card('Bài vừa nhập').classList.contains('song-card--highlight')).toBe(true));
      expect(useLibraryStore.getState().lastImportedId).toBeNull();
      expect(card('Trống cơm').classList.contains('song-card--highlight')).toBe(false);
      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(card('Bài vừa nhập').contains(scrolled[0])).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(HIGHLIGHT_MS + 1);
      });
      expect(card('Bài vừa nhập').classList.contains('song-card--highlight')).toBe(false);
    } finally {
      vi.useRealTimers();
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('a card shows its opening on a staff, at the saved transpose', async () => {
    const start = await prepareImport(new File([LOW_SONG], 'low.musicxml'));
    if (!start.ok || start.value.kind !== 'draft') throw new Error('expected a draft');
    await useLibraryStore.getState().saveImport(start.value.draft, 2);
    render(<LibraryScreen />);
    const staff = await waitFor(() => within(card('Bài thấp')).getByTestId('mini-staff'));
    expect(staff.getAttribute('aria-label')).toBe('Đoạn mở đầu của Bài thấp');
    const midis = [...staff.querySelectorAll('.mini-staff__note')].map((g) => Number(g.getAttribute('data-midi')));
    // C5 D5 E5 F5 G5 A5 B5 C6, saved two semitones up.
    expect(midis).toEqual([74, 76, 78, 79, 81, 83, 85, 86]);
  });
});

describe('Library practice summary (CAP-10)', () => {
  /** A saved one-note Chờ run of `scoreId` at `at`, right or wrong. */
  async function saveRun(scoreId: string, runId: string, at: number, right: boolean) {
    const save = createRunSaver({ canSave: () => true, run: data.run, now: () => at });
    const rows = [{ sessionId: runId, noteKey: '0:0:0', measureIndex: 0, expectedMidi: 74, measuredMidi: 74, centsFromTarget: 3, state: right ? ('correct' as const) : ('wrong' as const), onsetMs: null }];
    const run: FinishedRun = {
      runId,
      scoreId,
      notes: [],
      rows,
      snapshot: { mode: 'wait', profile: useProfileStore.getState().profiles[0], scoring: DEFAULT_SCORING_CONFIG, transpose: 0, tempoPct: 100, abSection: null, offsets: { micOffsetMs: 0, tapOffsetMs: 0 } },
      metrics: runMetrics(1, rows),
    };
    expect((await save(run)).saved).toBe(true);
  }

  it('a card shows its best %; a song without history shows nothing', async () => {
    await saveRun('starter:trong-com', 'r1', new Date(2026, 10, 20, 9).getTime(), true);
    await saveRun('starter:trong-com', 'r2', new Date(2026, 10, 23, 9).getTime(), false);
    render(<LibraryScreen />);
    const best = await within(card('Trống cơm')).findByTestId('song-card-best');
    expect(best.textContent).toBe('Tốt nhất 100%');
    for (const c of cards().filter((x) => !x.textContent?.includes('Trống cơm'))) expect(within(c).queryByTestId('song-card-best')).toBeNull();
  });
});

describe('Hidden and retired starter songs (storage v2)', () => {
  const titles = () => cards().map(titleOf);
  /** The visible starters only (hidden ones are rows in the disclosure, inside the same section). */
  const starterCards = () => [...screen.getByRole('region', { name: 'Bài mẫu' }).querySelectorAll<HTMLElement>(':scope > ul > [data-testid="song-card"]')];
  const hiddenBox = () => screen.queryByTestId('hidden-starters');

  it('⋯ → "Ẩn" hides a starter (no confirm, kept stored); "Hiện lại" returns it to its content-order place', async () => {
    render(<LibraryScreen />);
    const order = starterCards().map(titleOf);
    expect(order).toHaveLength(3);
    expect(hiddenBox()).toBeNull();

    openMenu(card(order[1]!));
    await act(async () => fireEvent.click(within(card(order[1]!)).getByRole('menuitem', { name: 'Ẩn' })));
    await waitFor(() => expect(starterCards()).toHaveLength(2));
    // Focus moves to the "Hiện bài mẫu đã ẩn (1)" link rather than falling to <body>.
    const toggle = within(hiddenBox()!).getByRole('button', { name: 'Hiện bài mẫu đã ẩn (1)' });
    await waitFor(() => expect(document.activeElement).toBe(toggle));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(starterCards().map(titleOf)).toEqual([order[0], order[2]]);
    expect(within(hiddenBox()!).queryByText(order[1]!)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toBe('Thu gọn bài mẫu đã ẩn (1)');
    expect(within(hiddenBox()!).getByText(order[1]!)).toBeTruthy();

    // Stored, and the song itself (score, deep link target) is untouched.
    const id = useLibraryStore.getState().scores.find((s) => s.title === order[1])!.id;
    expect(await storedPref(id)).toEqual({ scoreId: id, hidden: true });
    expect(await storedScore(id)).toBeTruthy();

    await act(async () => fireEvent.click(within(hiddenBox()!).getByRole('button', { name: 'Hiện lại' })));
    await waitFor(() => expect(hiddenBox()).toBeNull());
    expect(starterCards().map(titleOf)).toEqual(order);
    // Focus moves to the restored card's link.
    await waitFor(() => expect(document.activeElement).toBe(within(starterCards()[1]!).getByRole('link', { name: order[1]! })));
    expect(await storedPref(id)).toBeUndefined();
  });

  it('all three starters hidden: the starters list is empty and the link reads (3), after a reload too', async () => {
    const { setHidden, scores } = useLibraryStore.getState();
    for (const s of scores.filter((x) => x.source === 'starter')) expect((await setHidden(s.id, true)).ok).toBe(true);
    render(<LibraryScreen />);
    expect(starterCards()).toHaveLength(0);
    expect(within(hiddenBox()!).getByText('Hiện bài mẫu đã ẩn (3)')).toBeTruthy();

    // Reload: a fresh store hydrated from the same database.
    closeData();
    useLibraryStore.setState({ scores: [], starters: {}, prefs: {}, loaded: false });
    await act(async () => bootStorage(dbName));
    await waitFor(() => expect(hiddenBox()).toBeTruthy());
    expect(starterCards()).toHaveLength(0);
    expect(within(hiddenBox()!).getByText('Hiện bài mẫu đã ẩn (3)')).toBeTruthy();
  });

  it('a failed hide shows an error toast and changes nothing', async () => {
    render(<LibraryScreen />);
    const first = starterCards()[0]!;
    const restore = suspendData();
    openMenu(first);
    await act(async () => fireEvent.click(within(first).getByRole('menuitem', { name: 'Ẩn' })));
    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0].message).toMatch(/^Chưa lưu được\./);
    expect(starterCards()).toHaveLength(3);
    expect(hiddenBox()).toBeNull();
    expect(useLibraryStore.getState().prefs).toEqual({});
    restore();
  });

  it('a retired starter is one of the learner\'s songs: "Bài mẫu cũ", its best score, and delete removes score, cache, history and prefs', async () => {
    const trongCom = useLibraryStore.getState().scores.find((s) => s.id === 'starter:trong-com')!;
    const retired: Score = { ...trongCom, id: 'starter:bai-cu', title: 'Bài cũ đã bỏ', importedAt: 5 };
    await repos().scores.put(retired);
    const noteKey = { scoreId: retired.id, revision: 1, transpose: 0, parserVersion: 1 };
    await repos().expectedNotes.replace(noteKey, [{ ...noteKey, noteKey: '0:0:0', measureIndex: 0, measureLabel: '1', beatInMeasure: 0, startBeat: 0, durationBeat: 1, passIndex: 0, midi: 74 }]);
    const save = createRunSaver({ canSave: () => true, run: data.run, now: () => new Date(2026, 10, 20, 9).getTime() });
    const rows = [{ sessionId: 'old-run', noteKey: '0:0:0', measureIndex: 0, expectedMidi: 74, measuredMidi: 74, centsFromTarget: 0, state: 'correct' as const, onsetMs: null }];
    const saved = await save({
      runId: 'old-run',
      scoreId: retired.id,
      notes: [],
      rows,
      snapshot: { mode: 'wait', profile: useProfileStore.getState().profiles[0], scoring: DEFAULT_SCORING_CONFIG, transpose: 0, tempoPct: 100, abSection: null, offsets: { micOffsetMs: 0, tapOffsetMs: 0 } },
      metrics: runMetrics(1, rows),
    });
    expect(saved.saved).toBe(true);
    useLibraryStore.setState({ scores: [...useLibraryStore.getState().scores, retired] });
    // Its old hidden flag is ignored: it is not a starter any more.
    expect((await useLibraryStore.getState().setHidden(retired.id, true)).ok).toBe(true);
    expect((await useLibraryStore.getState().saveTempo(retired.id, 80)).ok).toBe(true);

    render(<LibraryScreen />);
    expect(starterCards()).toHaveLength(3);
    expect(hiddenBox()).toBeNull();
    const mine = within(screen.getByRole('region', { name: 'Bài của bạn' }));
    const retiredCard = mine.getByRole('link', { name: 'Bài cũ đã bỏ' }).closest('li')!;
    expect(within(retiredCard).getByText('Bài mẫu cũ')).toBeTruthy();
    expect((await within(retiredCard).findByTestId('song-card-best')).textContent).toBe('Tốt nhất 100%');
    expect(openMenu(retiredCard).map((i) => i.textContent)).toEqual(['Xoá']);

    fireEvent.click(within(retiredCard).getByRole('menuitem', { name: 'Xoá' }));
    await act(async () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Xoá' })));
    await waitFor(() => expect(titles()).not.toContain('Bài cũ đã bỏ'));
    expect(await storedScore(retired.id)).toBeNull();
    expect(await repos().expectedNotes.get(noteKey)).toEqual({ ok: true, value: null });
    expect(await repos().practice.listForScore(retired.id)).toEqual({ ok: true, value: [] });
    expect(await repos().practice.rowsFor('old-run')).toEqual({ ok: true, value: [] });
    expect(await storedPref(retired.id)).toBeUndefined();
    expect(useLibraryStore.getState().prefs[retired.id]).toBeUndefined();
  });

  it('a shipped starter whose file failed to load is listed nowhere and cannot be deleted', async () => {
    const { 'starter:ly-cay-da': _failed, ...loaded } = useLibraryStore.getState().starters;
    useLibraryStore.setState({ starters: loaded });
    render(<LibraryScreen />);
    expect(titles()).not.toContain('Lý cây đa');
    expect(starterCards()).toHaveLength(2);
    expect(screen.getByTestId('library-empty')).toBeTruthy();
    const r = await useLibraryStore.getState().remove('starter:ly-cay-da');
    expect(r.ok).toBe(false);
    expect(await storedScore('starter:ly-cay-da')).toBeTruthy();
  });

  it('a current starter still cannot be deleted', async () => {
    const r = await useLibraryStore.getState().remove('starter:trong-com');
    expect(r.ok).toBe(false);
    expect(await storedScore('starter:trong-com')).toBeTruthy();
  });

  it('saveTempo stores the clamped ratio (no grid: the transport snaps to BPM) and keeps the hidden flag', async () => {
    const { saveTempo, setHidden } = useLibraryStore.getState();
    await setHidden('starter:trong-com', true);
    await saveTempo('starter:trong-com', 72);
    expect(useLibraryStore.getState().prefs['starter:trong-com']).toEqual({ scoreId: 'starter:trong-com', tempoPct: 72, hidden: true });
    await saveTempo('starter:trong-com', 500);
    expect(await storedPref('starter:trong-com')).toEqual({ scoreId: 'starter:trong-com', tempoPct: 150, hidden: true });
    await saveTempo('starter:trong-com', Number.NaN);
    expect(useLibraryStore.getState().prefs['starter:trong-com']?.tempoPct).toBe(100);
  });

  it('splitLibrary: visible and hidden starters in content order, then imports and retired starters newest first', () => {
    const s = (id: string, importedAt: number, source: Score['source'] = 'starter'): Score => ({
      id,
      title: id,
      source,
      musicXml: '<score-partwise/>',
      transpose: 0,
      originalTempoBpm: 90,
      timeSignature: { beats: 2, beatType: 4 },
      keyFifths: 0,
      importedAt,
    });
    const info = (slug: string): StarterInfo => ({ slug, difficulty: 1, originKey: 'library.origin.bacBo', provisional: false });
    const starters = { 'starter:b': info('b'), 'starter:a': info('a'), 'starter:c': info('c') };
    const scores = [s('starter:a', 1), s('starter:old', 9), s('imp', 5, 'musicxml'), s('starter:c', 1), s('starter:b', 1)];
    const prefs = { 'starter:a': { scoreId: 'starter:a', hidden: true }, 'starter:old': { scoreId: 'starter:old', hidden: true } };
    const split = splitLibrary(scores, starters, prefs);
    expect(split.starters.map((x) => x.id)).toEqual(['starter:b', 'starter:c']);
    expect(split.hidden.map((x) => x.id)).toEqual(['starter:a']);
    expect(split.imports.map((x) => x.id)).toEqual(['starter:old', 'imp']);
    expect(splitLibrary(scores, starters).hidden).toEqual([]);
  });
});

describe('Import dialog (CAP-3, CAP-5)', () => {
  it('the empty step: drop box, "Chọn file", formats, the local-only note and "Đóng"', async () => {
    await act(async () => useLibraryStore.getState().openImport());
    render(<ImportDialog />);
    const dialog = screen.getByRole('dialog', { name: 'Nhập bài' });
    expect(within(dialog).getByText('Kéo file vào đây')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Chọn file' })).toBeTruthy();
    expect(within(dialog).getByText('.mxl')).toBeTruthy();
    expect(within(dialog).getByText('MIDI: thử nghiệm')).toBeTruthy();
    expect(within(dialog).getByText('Soạn bằng MuseScore?')).toBeTruthy();
    expect(within(dialog).getByText('Bài chỉ lưu trên máy của bạn.')).toBeTruthy();
    const close = within(dialog).getAllByRole('button', { name: 'Đóng' });
    fireEvent.click(close[close.length - 1]!);
    expect(useLibraryStore.getState().importRequest.open).toBe(false);
  });

  it('previews a summary with the range strip, saves ("Lưu bài"), closes, opens Library and toasts "Mở bài"', async () => {
    await openWith(new File([FIXTURES['ties.musicxml']], 'ties.musicxml'));
    const summary = await screen.findByTestId('import-summary');
    expect(within(summary).getByText('Ties')).toBeTruthy();
    expect(within(summary).getByText('Không có dấu hoá')).toBeTruthy();
    expect(within(summary).getByText('4/4')).toBeTruthy();
    expect(within(summary).getByText('♩ = 90')).toBeTruthy();
    expect(within(summary).getByText('4')).toBeTruthy();
    expect(screen.getByTestId('import-file-chip').textContent).toBe('ties.musicxml');
    expect(screen.getByTestId('mini-staff')).toBeTruthy();
    expect(screen.getByTestId('import-song-range').textContent).toBe('Nốt thấp nhất – cao nhất: Đô – La');
    expect(screen.queryByTestId('import-parts')).toBeNull();
    // C5 is below a sáo Rê: the text and the strip tell the same range and count.
    expect(screen.getByText('Có 1 nốt thấp hơn sáo của bạn.')).toBeTruthy();
    const strip = screen.getByRole('img', { name: /Bài này từ Đô – La/ });
    expect(strip.getAttribute('aria-label')).toContain('1 nốt ngoài tầm sáo');
    expect(within(strip).getAllByTestId('range-strip-outside')).toHaveLength(1);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().importRequest.open).toBe(false));
    const saved = useLibraryStore.getState().scores.find((s) => s.title === 'Ties')!;
    expect(saved).toBeTruthy();
    expect(useLibraryStore.getState().lastImportedId).toBe(saved.id);
    expect(window.location.hash).toBe('#/library');
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0].message).toBe('Đã thêm “Ties” vào Bài của bạn');
    expect(toasts()[0].action?.label).toBe('Mở bài');
    toasts()[0].action!.run();
    expect(window.location.hash).toBe(`#/song/${encodeURIComponent(saved.id)}`);
  });

  it('a failed save keeps the dialog open with an error', async () => {
    await openWith(new File([FIXTURES['ties.musicxml']], 'ties.musicxml'));
    await screen.findByTestId('import-summary');
    const restore = suspendData();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    expect(await screen.findByText('Chưa lưu được')).toBeTruthy();
    expect(useLibraryStore.getState().importRequest.open).toBe(true);
    expect(toasts()).toHaveLength(0);
    restore();
  });

  it('one note below the flute: offers "Dịch giọng +2" / "Giữ nguyên" and saves the accepted transpose', async () => {
    await openWith(new File([LOW_SONG], 'low.musicxml'));
    expect(await screen.findByText('Có 1 nốt thấp hơn sáo của bạn.')).toBeTruthy();
    expect(screen.queryByTestId('import-parts')).toBeNull();
    expect(screen.getByText('Ô nhịp 1: Đô')).toBeTruthy();
    const keep = screen.getByRole('radio', { name: 'Giữ nguyên' });
    const shift = screen.getByRole('radio', { name: 'Dịch giọng +2' });
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('import-song-range').textContent).toContain('Đô – Đô');
    fireEvent.click(shift);
    expect(shift.getAttribute('aria-checked')).toBe('true');
    // The span shown follows the transpose; the bar list still describes the file as written.
    expect(screen.getByTestId('import-song-range').textContent).toContain('Rê – Rê');
    expect(screen.getByRole('img', { name: /Rê – Rê/ }).getAttribute('aria-label')).toContain(': 0 nốt ngoài tầm sáo');
    expect(screen.getByText('Ô nhịp 1: Đô')).toBeTruthy();
    expect(keep.getAttribute('aria-checked')).toBe('false');
    fireEvent.keyDown(shift, { key: 'ArrowRight' });
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(keep);
    fireEvent.keyDown(keep, { key: 'ArrowLeft' });
    expect(shift.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Sau khi dịch giọng, mọi nốt đều nằm trong tầm sáo.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().scores.some((s) => s.title === 'Bài thấp')).toBe(true));
    const saved = useLibraryStore.getState().scores.find((s) => s.title === 'Bài thấp')!;
    expect(saved.transpose).toBe(2);
    expect(saved.musicXml).toBe(LOW_SONG);
    expect(saved.source).toBe('musicxml');
    expect(screen.queryByTestId('import-midi-marker')).toBeNull();
  });

  it('lists out-of-range notes by bar, each name once, across repeat passes', async () => {
    const n = (step: string, alter = 0) =>
      `<note><pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>5</octave></pitch><duration>1</duration></note>`;
    const song = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"/></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${n('C')}${n('C', 1)}${n('C')}${n('D')}</measure>
<measure number="2">${n('E')}${n('F')}${n('G')}${n('A')}<barline location="right"><repeat direction="backward"/></barline></measure></part></score-partwise>`;
    await openWith(new File([song], 'rep.musicxml'));
    expect(await screen.findByText('Có 6 nốt thấp hơn sáo của bạn.')).toBeTruthy();
    const items = within(screen.getByTestId('import-range')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Ô nhịp 1: Đô, Đô♯']);
    expect(screen.getByRole('img', { name: /6 nốt ngoài tầm sáo/ })).toBeTruthy();
  });

  it('a file dropped while an earlier one is still reading wins: the stale read is ignored', async () => {
    let release!: (b: ArrayBuffer) => void;
    const slow = {
      name: 'cham.musicxml',
      size: 10,
      arrayBuffer: () => new Promise<ArrayBuffer>((r) => (release = r)),
    } as unknown as File;
    await openWith(slow);
    expect(screen.getByText('Đang đọc bản nhạc…')).toBeTruthy();
    expect(screen.getByText('cham.musicxml')).toBeTruthy();
    await act(async () => useLibraryStore.getState().openImport(new File([FIXTURES['ties.musicxml']], 'ties.musicxml')));
    expect(await screen.findByText('Ties')).toBeTruthy();
    const other = FIXTURES['pickup.musicxml'].replace('<part-list>', '<work><work-title>Bài chậm</work-title></work><part-list>');
    await act(async () => {
      release(new TextEncoder().encode(other).buffer as ArrayBuffer);
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.getByText('Ties')).toBeTruthy();
    expect(screen.queryByText('Bài chậm')).toBeNull();
  });

  it('"Huỷ" while reading returns to the empty step and ignores the read', async () => {
    let release!: (b: ArrayBuffer) => void;
    const slow = { name: 'cham.musicxml', size: 10, arrayBuffer: () => new Promise<ArrayBuffer>((r) => (release = r)) } as unknown as File;
    await openWith(slow);
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.getByRole('button', { name: 'Chọn file' })).toBeTruthy();
    await act(async () => {
      release(new TextEncoder().encode(FIXTURES['ties.musicxml']).buffer as ArrayBuffer);
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(screen.queryByTestId('import-summary')).toBeNull();
    expect(screen.getByRole('button', { name: 'Chọn file' })).toBeTruthy();
  });

  it('when no shift fits, only "Giữ nguyên" is offered, with a note saying so', async () => {
    const wide = LOW_SONG.replace('<step>C</step><octave>6</octave>', '<step>C</step><octave>8</octave>');
    await openWith(new File([wide], 'wide.musicxml'));
    expect(await screen.findByText('Có 1 nốt cao hơn sáo của bạn.')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /^Dịch giọng/ })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Giữ nguyên' })).toBeTruthy();
    expect(screen.getByText(/Không có cách dịch giọng nào/)).toBeTruthy();
  });

  it('a 6 MB file shows import.tooLarge with the file row, "Đóng" and "Chọn file khác"', async () => {
    await openWith(new File([new Uint8Array(6 * 1024 * 1024)], 'big.musicxml'));
    expect(await screen.findByText('File quá lớn')).toBeTruthy();
    const row = screen.getByTestId('import-file');
    expect(within(row).getByText('big.musicxml')).toBeTruthy();
    expect(within(row).getByText('6 MB · không mở được')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Đóng' }).length).toBeGreaterThan(1);
  });

  it.each([
    ['song.pdf', '%PDF', 'Chưa đọc được loại file này'],
    ['song.mid', 'MThd', 'File bị hỏng hoặc không đọc được'],
    ['bad.xml', '<score-partwise>', 'File bị hỏng hoặc không đọc được'],
    ['timewise.xml', '<score-timewise><part-list/></score-timewise>', 'File bị hỏng hoặc không đọc được'],
    [
      'rests.xml',
      '<score-partwise><part-list><score-part id="P1"/><score-part id="P2"/></part-list><part id="P1"><measure number="1"><note><rest/><duration>4</duration></note></measure></part><part id="P2"><measure number="1"><note><rest/><duration>4</duration></note></measure></part></score-partwise>',
      'Không tìm thấy giai điệu',
    ],
  ])('%s → a plain-language error that keeps "Chọn file khác"', async (name, text, title) => {
    await openWith(new File([text], name));
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
  });

  it('choosing a file through the picker previews it', async () => {
    await act(async () => useLibraryStore.getState().openImport());
    render(<ImportDialog />);
    expect(screen.getByRole('dialog', { name: 'Nhập bài' })).toBeTruthy();
    const input = screen.getByTestId('import-file-input') as HTMLInputElement;
    expect(input.accept).toBe('.musicxml,.xml,.mxl,.mid,.midi');
    await act(async () =>
      fireEvent.change(input, { target: { files: [new File([FIXTURES['pickup.musicxml']], 'Lý ngựa ô.musicxml')] } }),
    );
    expect(await screen.findByText('Lý ngựa ô')).toBeTruthy();
    expect(screen.getByText('Mọi nốt đều nằm trong tầm sáo của bạn.')).toBeTruthy();
    expect(screen.getByRole('img', { name: /0 nốt ngoài tầm sáo/ })).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('Esc closes the dialog', async () => {
    await act(async () => useLibraryStore.getState().openImport());
    render(<ImportDialog />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(useLibraryStore.getState().importRequest.open).toBe(false);
  });
});

describe('Multi-part MusicXML (story 27)', () => {
  it('two parts: "Chọn bè giai điệu" with the flute part preselected; only the chosen part is saved', async () => {
    await openWith(new File([FIXTURES['two-voices.musicxml']], 'hai-be.musicxml'));
    const group = await screen.findByTestId('import-parts');
    expect(screen.getByRole('heading', { name: 'Chọn bè giai điệu' })).toBeTruthy();
    expect(screen.getByText('File “hai-be.musicxml” có 2 bè. Chọn bè bạn muốn thổi bằng sáo.')).toBeTruthy();
    expect(screen.getByText(/Chỉ bè được chọn được lưu vào thư viện/)).toBeTruthy();
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-labelledby') && document.getElementById(r.getAttribute('aria-labelledby')!)!.textContent)).toEqual(['Flute', 'Bass']);
    const [flute, bass] = radios as [HTMLElement, HTMLElement];
    expect(flute.getAttribute('aria-checked')).toBe('true');
    expect(within(flute).getByText('Vừa tầm sáo')).toBeTruthy();
    expect(within(flute).getByText('3 nốt · Rê – Sol')).toBeTruthy();
    expect(within(bass).getByText('Có 1 nốt ngoài tầm sáo')).toBeTruthy();
    // Arrow keys move the selection; one tab stop.
    expect(flute.tabIndex).toBe(0);
    expect(bass.tabIndex).toBe(-1);
    fireEvent.keyDown(flute, { key: 'ArrowDown' });
    expect(bass.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(bass);
    fireEvent.keyDown(bass, { key: 'ArrowUp' });
    expect(flute.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    const summary = screen.getByTestId('import-summary');
    expect(within(summary).getByText('3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Chọn bè giai điệu' }));
    expect(within(screen.getByTestId('import-parts')).getAllByRole('radio')[0]!.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().importRequest.open).toBe(false));
    const saved = useLibraryStore.getState().scores.find((s) => s.source === 'musicxml' && s.title === 'hai-be')!;
    expect(saved.musicXml.match(/<part /g)).toHaveLength(1);
    expect(saved.musicXml.match(/<score-part /g)).toHaveLength(1);
    expect(saved.musicXml).toContain('<part-name>Flute</part-name>');
    expect(saved.musicXml).not.toContain('Bass');
    const notes = await useLibraryStore.getState().expectedNotes(saved.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([76, 74, 79]);
  });

  it('picking the other part saves that part', async () => {
    await openWith(new File([FIXTURES['two-voices.musicxml']], 'hai-be.musicxml'));
    const group = await screen.findByTestId('import-parts');
    fireEvent.click(within(group).getAllByRole('radio')[1]!);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByText('Có 1 nốt thấp hơn sáo của bạn.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().importRequest.open).toBe(false));
    const saved = useLibraryStore.getState().scores.find((s) => s.title === 'hai-be')!;
    expect(saved.musicXml).toContain('<part-name>Bass</part-name>');
    expect(saved.musicXml).not.toContain('Flute');
    const notes = await useLibraryStore.getState().expectedNotes(saved.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([48]);
  });
});

const midiFile = (spec: FixtureSong, name = 'ba-be.mid') => new File([buildMidi(spec) as BlobPart], name);

describe('MIDI import (CAP-4)', () => {
  it('3 tracks: pick the melody, snap, fix key and time, save; the card shows the chip after a reload', async () => {
    await openWith(midiFile(THREE_TRACKS));
    expect(await screen.findByText('Chọn bè giai điệu')).toBeTruthy();
    const tracks = within(screen.getByTestId('midi-tracks')).getAllByRole('radio');
    expect(tracks).toHaveLength(2); // drums hidden
    const sao = tracks.find((b) => b.textContent?.startsWith('Sáo'))!;
    const bass = tracks.find((b) => b.textContent?.startsWith('Bass'))!;
    expect(sao.textContent).toContain('5 nốt');
    expect(sao.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(bass);
    expect(bass.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sao);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    expect(screen.getByText('Làm tròn nhịp')).toBeTruthy();
    const stats = screen.getByTestId('midi-stats');
    expect(within(stats).getByText('Số nốt bị dịch: 0')).toBeTruthy();
    expect(within(stats).getByText('Lệch lưới: 0%')).toBeTruthy();
    expect(within(stats).getByText('Số nốt sau khi làm tròn: 5')).toBeTruthy();
    expect(screen.queryByTestId('import-offgrid')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Móc kép (1/16)' }));
    expect(screen.getByRole('button', { name: 'Móc kép (1/16)' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    const key = screen.getByLabelText('Giọng (dấu hoá)') as HTMLSelectElement;
    const beats = screen.getByLabelText('Số phách mỗi ô nhịp') as HTMLSelectElement;
    expect(key.value).toBe('2'); // from the file's key signature
    expect(beats.value).toBe('3');
    expect(screen.getByText('Giọng lấy từ file.')).toBeTruthy();
    fireEvent.change(key, { target: { value: '1' } });
    fireEvent.change(beats, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));

    const marker = await screen.findByTestId('import-midi-marker');
    expect(within(marker).getByText('Thử nghiệm')).toBeTruthy();
    expect(within(marker).getByText('Nhịp có thể lệch — kiểm tra trước khi luyện.')).toBeTruthy();
    const summary = screen.getByTestId('import-summary');
    expect(within(summary).getByText('Ba bè')).toBeTruthy();
    expect(within(summary).getByText('1 dấu thăng')).toBeTruthy();
    expect(within(summary).getByText('2/4')).toBeTruthy();
    expect(within(summary).getByText('♩ = 90')).toBeTruthy();
    expect(within(summary).getByText('5')).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().importRequest.open).toBe(false));
    const saved = useLibraryStore.getState().scores.find((s) => s.title === 'Ba bè')!;
    expect(saved.source).toBe('midi');
    expect(saved.keyFifths).toBe(1);
    expect(saved.timeSignature).toEqual({ beats: 2, beatType: 4 });
    expect(saved.musicXml).toContain('<fifths>1</fifths>');
    expect(saved.musicXml).toContain('<time><beats>2</beats><beat-type>4</beat-type></time>');
    const notes = await useLibraryStore.getState().expectedNotes(saved.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([74, 76, 78, 79, 81]);

    // Reload: a fresh store hydrated from the same database.
    closeData();
    useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
    await bootStorage(dbName);
    render(<LibraryScreen />);
    const c = card('Ba bè');
    expect(within(c).getByTestId('experimental-chip').textContent).toBe('Thử nghiệm');
    expect(within(c).getByText('Đã nhập · MIDI')).toBeTruthy();
    expect(within(c).getByText('Nhịp có thể lệch — kiểm tra trước khi luyện.')).toBeTruthy();
    expect(within(card('Trống cơm')).queryByTestId('experimental-chip')).toBeNull();
  });

  it('a single-track live-played file skips the track step, warns at quantise and preview, and still saves', async () => {
    const jitter = [0.2, -0.22, 0.21, 0, -0.2, 0, 0.23, -0.21];
    const live: FixtureSong = {
      tracks: [{ name: 'Live', notes: jitter.map((j, i): [number, number, number] => [74 + (i % 5), i + 1 + j, 0.8]) }],
    };
    await openWith(midiFile(live, 'live.mid'));
    expect(await screen.findByText('Làm tròn nhịp')).toBeTruthy();
    expect(screen.queryByText('Chọn bè giai điệu')).toBeNull();
    expect(screen.getByTestId('import-offgrid')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByText('Giọng được đoán từ các nốt. Bạn sửa lại nếu chưa đúng nhé.')).toBeTruthy();
    expect(screen.getByText('File không ghi nhịp nên tạm đặt 4/4.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    expect(await screen.findByTestId('import-offgrid')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().scores.some((s) => s.source === 'midi')).toBe(true));
  });

  it('picking the non-preselected track: its own guessed key, and its pitches are saved', async () => {
    const gMajorHigh: [number, number, number][] = [[79, 0, 2], [81, 2, 1], [83, 3, 1], [84, 4, 1], [86, 5, 2], [88, 7, 1], [90, 8, 1], [91, 9, 2], [86, 11, 1]];
    const fMajorLow: [number, number, number][] = [[65, 0, 2], [67, 2, 1], [69, 3, 1], [70, 4, 1], [72, 5, 2], [74, 7, 1], [76, 8, 1], [77, 9, 2], [72, 11, 1]];
    await openWith(midiFile({ tracks: [{ name: 'Cao', notes: gMajorHigh }, { name: 'Tram', notes: fMajorLow }] }, 'hai-be.mid'));
    const tracks = within(await screen.findByTestId('midi-tracks')).getAllByRole('radio');
    const cao = tracks.find((b) => b.textContent?.startsWith('Cao'))!;
    const tram = tracks.find((b) => b.textContent?.startsWith('Tram'))!;
    expect(cao.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(tram);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect((screen.getByLabelText('Giọng (dấu hoá)') as HTMLSelectElement).value).toBe('-1');
    expect(screen.getByText('Giọng được đoán từ các nốt. Bạn sửa lại nếu chưa đúng nhé.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    await screen.findByTestId('import-midi-marker');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu bài' })));
    await waitFor(() => expect(useLibraryStore.getState().scores.some((s) => s.source === 'midi')).toBe(true));
    const saved = useLibraryStore.getState().scores.find((s) => s.source === 'midi')!;
    expect(saved.keyFifths).toBe(-1);
    const notes = await useLibraryStore.getState().expectedNotes(saved.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual(fMajorLow.map(([m]) => m));
  });

  it('Back to the track step and Continue on the same track keeps the edited key/time; focus follows the step', async () => {
    await openWith(midiFile(THREE_TRACKS));
    await screen.findByText('Chọn bè giai điệu');
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Làm tròn nhịp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.change(screen.getByLabelText('Giọng (dấu hoá)'), { target: { value: '-3' } });
    fireEvent.change(screen.getByLabelText('Số phách mỗi ô nhịp'), { target: { value: '6' } });
    fireEvent.change(screen.getByLabelText('Loại phách'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Chọn bè giai điệu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect((screen.getByLabelText('Giọng (dấu hoá)') as HTMLSelectElement).value).toBe('-3');
    expect((screen.getByLabelText('Số phách mỗi ô nhịp') as HTMLSelectElement).value).toBe('6');
    expect((screen.getByLabelText('Loại phách') as HTMLSelectElement).value).toBe('8');
  });

  it('a damaged .mid: neutral badFile title with the MIDI next step', async () => {
    await openWith(new File(['MThd garbage garbage garbage'], 'hong.mid'));
    expect(await screen.findByText('File bị hỏng hoặc không đọc được')).toBeTruthy();
    expect(screen.getByText(/File MIDI này bị hỏng/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
  });

  it('drums only: import.noMelody with the MIDI next step and "Chọn file khác"', async () => {
    await openWith(midiFile({ tracks: [{ name: 'Drums', channel: 9, notes: [[36, 0, 1], [38, 1, 1]] }] }, 'trong.mid'));
    expect(await screen.findByText('Không tìm thấy giai điệu')).toBeTruthy();
    expect(screen.getByText(/File MIDI này không có bè giai điệu rõ ràng/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
  });
});
