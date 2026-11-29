import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRunSaver, type FinishedRun } from '../../app/practice/save-run';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
import { buildMidi, THREE_TRACKS, type FixtureSong } from '../../test-fixtures/midi/build';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { ImportDialog } from './ImportDialog';
import { LibraryScreen } from './LibraryScreen';

let counter = 0;

beforeEach(async () => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false, importRequest: { open: false, file: null, nonce: 0 } });
  await bootStorage(`library-ui-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  window.location.hash = '';
});

const cards = () => screen.queryAllByTestId('song-card');
const card = (title: string) => cards().find((c) => c.textContent?.includes(title))!;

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

describe('Library screen (CAP-3)', () => {
  it('shows the starter songs with origin and difficulty dots, no delete, and the empty "Bài của bạn" zone', () => {
    render(<LibraryScreen />);
    expect(screen.getByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Bài mẫu' })).toBeTruthy();
    expect(cards()).toHaveLength(3);
    const trongCom = card('Trống cơm');
    expect(within(trongCom).getByRole('link', { name: 'Trống cơm' }).getAttribute('href')).toBe('#/song/starter%3Atrong-com');
    expect(within(trongCom).getByText('Dân ca quan họ Bắc Ninh')).toBeTruthy();
    expect(within(trongCom).getByRole('img', { name: /^Độ khó [123]\/3$/ })).toBeTruthy();
    for (const c of cards()) expect(within(c).queryByRole('button', { name: 'Xoá' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Bài của bạn' })).toBeTruthy();
    expect(screen.getByText('Chưa có bài nào của riêng bạn. Kéo file MusicXML vào đây.')).toBeTruthy();
  });

  it('"Nhập bài" opens the import dialog request', () => {
    render(<LibraryScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Nhập bài' }));
    expect(useLibraryStore.getState().importRequest).toMatchObject({ open: true, file: null });
  });

  it('imports newest first after the starters, and "Xoá" asks once before deleting', async () => {
    const { saveImport } = useLibraryStore.getState();
    const meta = { keyFifths: 0, timeSignature: { beats: 4, beatType: 4 }, tempoBpm: 100, noteCount: 1, lowestMidi: 74, highestMidi: 74 };
    const notes = [{ noteKey: '0:0:0', measureIndex: 0, measureLabel: '1', beatInMeasure: 0, startBeat: 0, durationBeat: 1, passIndex: 0, midi: 74 }];
    await saveImport({ musicXml: '<score-partwise/>', meta: { ...meta, title: 'Bài cũ' }, notes }, 0);
    await new Promise((r) => setTimeout(r, 5));
    await saveImport({ musicXml: '<score-partwise/>', meta: { ...meta, title: 'Bài mới' }, notes }, 0);
    render(<LibraryScreen />);
    expect(cards().map((c) => c.querySelector('a')!.textContent)).toEqual(
      expect.arrayContaining(['Bài mới', 'Bài cũ']),
    );
    const titles = cards().map((c) => c.querySelector('a')!.textContent);
    expect(titles.indexOf('Bài mới')).toBe(3);
    expect(titles.indexOf('Bài cũ')).toBe(4);
    expect(within(card('Bài mới')).getByText('Đã nhập · MusicXML')).toBeTruthy();

    fireEvent.click(within(card('Bài cũ')).getByRole('button', { name: 'Xoá' }));
    expect(within(card('Bài cũ')).getByText('Xoá «Bài cũ» khỏi thư viện?')).toBeTruthy();
    await act(async () => fireEvent.click(within(card('Bài cũ')).getByRole('button', { name: 'Xoá' })));
    await waitFor(() => expect(cards()).toHaveLength(4));
    const db = useStorageStore.getState().db!;
    expect((await db.Score.toArray()).map((s) => s.title)).not.toContain('Bài cũ');
  });
});

describe('Library practice summary (CAP-10)', () => {
  /** A saved one-note Chờ run of `scoreId` at `at`, right or wrong. */
  async function saveRun(scoreId: string, runId: string, at: number, right: boolean) {
    const save = createRunSaver({ db: () => useStorageStore.getState().db, now: () => at });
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

  it('a card shows its best % and last practised date; a song without history shows nothing', async () => {
    await saveRun('starter:trong-com', 'r1', new Date(2026, 10, 20, 9).getTime(), true);
    await saveRun('starter:trong-com', 'r2', new Date(2026, 10, 23, 9).getTime(), false);
    render(<LibraryScreen />);
    const best = await within(card('Trống cơm')).findByTestId('song-card-best');
    expect(best.textContent).toBe('Tốt nhất 100% · 23/11/2026');
    for (const c of cards().filter((x) => !x.textContent?.includes('Trống cơm'))) expect(within(c).queryByTestId('song-card-best')).toBeNull();
  });
});

describe('Import dialog (CAP-3, CAP-5)', () => {
  it('previews a summary, saves to the library and closes', async () => {
    await openWith(new File([FIXTURES['ties.musicxml']], 'ties.musicxml'));
    const summary = await screen.findByTestId('import-summary');
    expect(within(summary).getByText('Ties')).toBeTruthy();
    expect(within(summary).getByText('Không có dấu hoá')).toBeTruthy();
    expect(within(summary).getByText('4/4')).toBeTruthy();
    expect(within(summary).getByText('♩ = 90')).toBeTruthy();
    expect(within(summary).getByText('4')).toBeTruthy();
    expect(within(summary).getByText('Đô – La')).toBeTruthy();
    // C5 is below a sáo Rê, so the range check speaks up.
    expect(screen.getByText('Có 1 nốt thấp hơn sáo của bạn.')).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu vào thư viện' })));
    await waitFor(() => expect(useLibraryStore.getState().importRequest.open).toBe(false));
    expect(useLibraryStore.getState().scores.some((s) => s.title === 'Ties')).toBe(true);
    expect(window.location.hash).toBe('#/library');
  });

  it('one note below the flute: offers "Dịch giọng +2" / "Giữ nguyên" and saves the accepted transpose', async () => {
    await openWith(new File([LOW_SONG], 'low.musicxml'));
    expect(await screen.findByText('Có 1 nốt thấp hơn sáo của bạn.')).toBeTruthy();
    expect(screen.getByText('Ô nhịp 1: Đô')).toBeTruthy();
    const keep = screen.getByRole('button', { name: 'Giữ nguyên' });
    const shift = screen.getByRole('button', { name: 'Dịch giọng +2' });
    expect(keep.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(shift);
    expect(shift.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Sau khi dịch giọng, mọi nốt đều nằm trong tầm sáo.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu vào thư viện' })));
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
  });

  it('a file dropped while an earlier one is still reading wins: the stale read is ignored', async () => {
    let release!: (b: ArrayBuffer) => void;
    const slow = {
      name: 'cham.musicxml',
      size: 10,
      arrayBuffer: () => new Promise<ArrayBuffer>((r) => (release = r)),
    } as unknown as File;
    await openWith(slow);
    expect(screen.getByText('Đang đọc file…')).toBeTruthy();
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

  it('when no shift fits, only "Giữ nguyên" is offered, with a note saying so', async () => {
    const wide = LOW_SONG.replace('<step>C</step><octave>6</octave>', '<step>C</step><octave>8</octave>');
    await openWith(new File([wide], 'wide.musicxml'));
    expect(await screen.findByText('Có 1 nốt cao hơn sáo của bạn.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Dịch giọng/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Giữ nguyên' })).toBeTruthy();
    expect(screen.getByText(/Không có cách dịch giọng nào/)).toBeTruthy();
  });

  it('a 6 MB file shows import.tooLarge with "Chọn file khác"', async () => {
    await openWith(new File([new Uint8Array(6 * 1024 * 1024)], 'big.musicxml'));
    expect(await screen.findByText('File quá lớn')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
  });

  it.each([
    ['song.pdf', '%PDF', 'Chưa đọc được loại file này'],
    ['song.mid', 'MThd', 'File bị hỏng hoặc không đọc được'],
    ['bad.xml', '<score-partwise>', 'File bị hỏng hoặc không đọc được'],
    ['timewise.xml', '<score-timewise><part-list/></score-timewise>', 'File bị hỏng hoặc không đọc được'],
  ])('%s → a plain-language error that keeps "Chọn file khác"', async (name, text, title) => {
    await openWith(new File([text], name));
    expect(await screen.findByText(title)).toBeTruthy();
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
  });

  it('Esc closes the dialog', async () => {
    await act(async () => useLibraryStore.getState().openImport());
    render(<ImportDialog />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(useLibraryStore.getState().importRequest.open).toBe(false);
  });
});

const midiFile = (spec: FixtureSong, name = 'ba-be.mid') => new File([buildMidi(spec) as BlobPart], name);

describe('MIDI import (CAP-4)', () => {
  it('3 tracks: pick the melody, snap, fix key and time, save; the card shows the chip after a reload', async () => {
    await openWith(midiFile(THREE_TRACKS));
    expect(await screen.findByText('Chọn bè giai điệu')).toBeTruthy();
    const tracks = within(screen.getByTestId('midi-tracks')).getAllByRole('button');
    expect(tracks).toHaveLength(2); // drums hidden
    const sao = tracks.find((b) => b.textContent?.startsWith('Sáo'))!;
    const bass = tracks.find((b) => b.textContent?.startsWith('Bass'))!;
    expect(sao.textContent).toContain('5 nốt');
    expect(sao.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(bass);
    expect(bass.getAttribute('aria-pressed')).toBe('true');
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

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu vào thư viện' })));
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
    const name = useStorageStore.getState().db!.name;
    useStorageStore.getState().db?.close();
    useStorageStore.setState({ db: null });
    useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
    await bootStorage(name);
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
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu vào thư viện' })));
    await waitFor(() => expect(useLibraryStore.getState().scores.some((s) => s.source === 'midi')).toBe(true));
  });

  it('picking the non-preselected track: its own guessed key, and its pitches are saved', async () => {
    const gMajorHigh: [number, number, number][] = [[79, 0, 2], [81, 2, 1], [83, 3, 1], [84, 4, 1], [86, 5, 2], [88, 7, 1], [90, 8, 1], [91, 9, 2], [86, 11, 1]];
    const fMajorLow: [number, number, number][] = [[65, 0, 2], [67, 2, 1], [69, 3, 1], [70, 4, 1], [72, 5, 2], [74, 7, 1], [76, 8, 1], [77, 9, 2], [72, 11, 1]];
    await openWith(midiFile({ tracks: [{ name: 'Cao', notes: gMajorHigh }, { name: 'Tram', notes: fMajorLow }] }, 'hai-be.mid'));
    const tracks = within(await screen.findByTestId('midi-tracks')).getAllByRole('button');
    const cao = tracks.find((b) => b.textContent?.startsWith('Cao'))!;
    const tram = tracks.find((b) => b.textContent?.startsWith('Tram'))!;
    expect(cao.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(tram);
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect((screen.getByLabelText('Giọng (dấu hoá)') as HTMLSelectElement).value).toBe('-1');
    expect(screen.getByText('Giọng được đoán từ các nốt. Bạn sửa lại nếu chưa đúng nhé.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem trước' }));
    await screen.findByTestId('import-midi-marker');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu vào thư viện' })));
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
