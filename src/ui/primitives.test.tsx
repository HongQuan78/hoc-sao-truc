import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink, IconButton } from './Button';
import { Card } from './Card';
import { Menu } from './Menu';
import { Notice } from './Notice';
import { SegmentedControl } from './SegmentedControl';
import { PageSkeleton, Skeleton } from './Skeleton';
import { StepProgress } from './StepProgress';
import { AppTopBar } from './AppTopBar';
import { LevelMeter, levelOf } from './LevelMeter';
import { ListeningPill } from './ListeningPill';
import { TopBarSlot } from './TopBarSlot';
import { Switch } from './Switch';
import { Toast, ToastViewport } from './Toast';
import { useDelayedVisibility } from './use-delayed-visibility';
import { RangeStrip } from './RangeStrip';
import { Tabs } from './Tabs';

afterEach(() => {
  vi.useRealTimers();
});

describe('Button', () => {
  it('a disabled button shows its reason as visible text wired by aria-describedby', () => {
    render(
      <Button variant="primary" disabled disabledReason="Cần micro để bắt đầu">
        Bắt đầu
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Bắt đầu' });
    expect(button.className).toContain('button--primary');
    const reason = screen.getByText('Cần micro để bắt đầu');
    expect(button.getAttribute('aria-describedby')).toBe(reason.id);
  });

  it('no reason is rendered while enabled; ButtonLink and IconButton render their roles', () => {
    render(
      <>
        <Button disabledReason="x">Lưu</Button>
        <ButtonLink href="#/library" variant="link">
          Xem bài
        </ButtonLink>
        <IconButton label="Đóng" bordered>
          <svg />
        </IconButton>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Lưu' }).getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('x')).toBeNull();
    expect(screen.getByRole('link', { name: 'Xem bài' }).className).toContain('button--link');
    expect(screen.getByRole('button', { name: 'Đóng' }).className).toContain('icon-button--bordered');
  });
});

describe('Button, busy', () => {
  it('reads out what it is doing and keeps focus: aria-disabled, never disabled', () => {
    const { rerender } = render(<Button busyLabel="Đang lưu">Lưu</Button>);
    const button = screen.getByRole('button', { name: 'Lưu' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    button.focus();
    rerender(
      <Button busy busyLabel="Đang lưu">
        Lưu
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Đang lưu' })).toBe(button);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(button);
  });
});

describe('Menu header', () => {
  it('shows above the items without being one, and the first item still takes focus', () => {
    render(<Menu label="Tài khoản của Lan" icon="L" buttonClassName="avatar" tooltip="Ngoại tuyến" header="lan@example.com" items={[{ id: 'a', label: 'Bài của tôi', onSelect: vi.fn() }]} />);
    const button = screen.getByRole('button', { name: 'Tài khoản của Lan' });
    expect([button.className, button.title]).toEqual(['avatar', 'Ngoại tuyến']);
    fireEvent.click(button);
    expect(screen.getByRole('menu').textContent).toContain('lan@example.com');
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Bài của tôi' }));
  });
});

describe('SegmentedControl', () => {
  function Harness({ onChange = vi.fn() }: { onChange?: (v: string) => void }) {
    const [value, setValue] = useState('solfege');
    return (
      <SegmentedControl
        label="Tên nốt"
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
        options={[
          { value: 'solfege', label: 'Đô Rê Mi' },
          { value: 'letter', label: 'C D E' },
          { value: 'off', label: 'Tắt' },
        ]}
      />
    );
  }

  it('is a radiogroup with a roving tabindex; arrows move and select, wrapping; Home / End jump', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'Tên nốt' })).toBeTruthy();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1]);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');

    fireEvent.keyDown(radios[0], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('letter');
    expect(document.activeElement).toBe(radios[1]);
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);

    fireEvent.keyDown(radios[1], { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('off');
    fireEvent.keyDown(radios[2], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('solfege');
    fireEvent.keyDown(radios[0], { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('off');
    fireEvent.keyDown(radios[2], { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('solfege');
    fireEvent.click(radios[1]);
    expect(onChange).toHaveBeenLastCalledWith('letter');
  });
});

describe('Switch', () => {
  it('is a labelled role=switch that toggles aria-checked', () => {
    function Harness() {
      const [on, setOn] = useState(false);
      return <Switch label="Thế bấm" description="Hiện hình thế bấm dưới mỗi nốt" checked={on} onChange={setOn} />;
    }
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Thế bấm' });
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sw.getAttribute('aria-describedby')).toBe(screen.getByText('Hiện hình thế bấm dưới mỗi nốt').id);
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });
});

describe('Menu', () => {
  const setup = () => {
    const rename = vi.fn();
    const remove = vi.fn();
    const cardClick = vi.fn();
    render(
      // A click handler on an ancestor stands in for the card link.
      <div onClick={cardClick}>
        <Card href="#/song/a" linkLabel="Trống cơm">
          <Menu
            label="Thêm tuỳ chọn"
            items={[
              { id: 'rename', label: 'Đổi tên', onSelect: rename },
              { id: 'hide', label: 'Ẩn bài', onSelect: vi.fn() },
              { id: 'delete', label: 'Xoá', onSelect: remove, tone: 'destructive' },
            ]}
          />
        </Card>
        <button type="button">outside</button>
      </div>,
    );
    return { rename, remove, cardClick, button: screen.getByRole('button', { name: 'Thêm tuỳ chọn' }) };
  };

  it('Enter / ArrowDown open it and focus the first item; arrows, Home and End move; Esc closes and returns focus', () => {
    const { button } = setup();
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.focus();
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);

    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[2]);
    expect(items[2].getAttribute('data-tone')).toBe('destructive');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);

    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);
  });

  it('choosing an item runs it and closes; no click reaches the card; an outside click closes it', () => {
    const { button, remove, cardClick } = setup();
    fireEvent.click(button);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xoá' }));
    expect(remove).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(cardClick).not.toHaveBeenCalled();

    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(cardClick).not.toHaveBeenCalled();
  });

  it('a linked card exposes one stretched link named by linkLabel', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Trống cơm' }).getAttribute('href')).toBe('#/song/a');
  });
});

describe('Toast', () => {
  type Item = { id: number; message: string; action?: { label: string; run: () => void } };
  /** A local FIFO standing in for app/toast (ui/ may not import app/). */
  let push: (item: Omit<Item, 'id'>) => void = () => {};
  let setHeld: (held: boolean) => void = () => {};
  function Host() {
    const [queue, setQueue] = useState<Item[]>([]);
    const [held, hold] = useState(false);
    push = (item) => setQueue((q) => [...q, { ...item, id: (q.at(-1)?.id ?? 0) + 1 }]);
    setHeld = hold;
    const current = held ? null : (queue[0] ?? null);
    const dismiss = (id: number) => setQueue((q) => q.filter((t) => t.id !== id));
    return (
      <ToastViewport>
        {current && (
          <Toast
            key={current.id}
            message={current.message}
            action={current.action ? { label: current.action.label, onAction: current.action.run } : null}
            dismissLabel="Đóng thông báo"
            onDismiss={() => dismiss(current.id)}
          />
        )}
      </ToastViewport>
    );
  }

  it('shows one toast at a time in a polite region and auto-dismisses each after 5s', () => {
    vi.useFakeTimers();
    render(<Host />);
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    act(() => {
      push({ message: 'Đã nhập bài.' });
      push({ message: 'Đã xoá bài.' });
    });
    expect(screen.getByText('Đã nhập bài.')).toBeTruthy();
    expect(screen.queryByText('Đã xoá bài.')).toBeNull();
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.getByText('Đã nhập bài.')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Đã nhập bài.')).toBeNull();
    expect(screen.getByText('Đã xoá bài.')).toBeTruthy();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.queryByText('Đã xoá bài.')).toBeNull();
  });

  it('pauses while hovered or focused and resumes with the time left', () => {
    vi.useFakeTimers();
    render(<Host />);
    act(() => {
      push({ message: 'Có bản mới.' });
    });
    const toast = screen.getByText('Có bản mới.').closest('.toast') as HTMLElement;
    act(() => vi.advanceTimersByTime(3000));
    fireEvent.mouseEnter(toast);
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText('Có bản mới.')).toBeTruthy();
    fireEvent.mouseLeave(toast);
    fireEvent.focus(screen.getByRole('button', { name: 'Đóng thông báo' }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText('Có bản mới.')).toBeTruthy();
    fireEvent.blur(screen.getByRole('button', { name: 'Đóng thông báo' }));
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByText('Có bản mới.')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText('Có bản mới.')).toBeNull();
  });

  it('carries at most one action, which runs and dismisses; hold(true) defers toasts until released', () => {
    const run = vi.fn();
    render(<Host />);
    act(() => {
      setHeld(true);
      push({ message: 'Có bản mới.', action: { label: 'Tải lại', run } });
    });
    expect(screen.queryByText('Có bản mới.')).toBeNull();
    act(() => setHeld(false));
    expect(screen.getAllByRole('button')).toHaveLength(2); // the action + ✕
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByText('Có bản mới.')).toBeNull();
  });
});

describe('Toast — story 34 additions', () => {
  it('a sticky toast never counts down; its action runs without dismissing it', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const run = vi.fn();
    render(
      <ToastViewport>
        <Toast message="Chưa lưu được." detail="Hãy thử lại." icon="error" sticky action={{ label: 'Thử lại', onAction: run }} dismissLabel="Đóng thông báo" onDismiss={onDismiss} />
      </ToastViewport>,
    );
    act(() => vi.advanceTimersByTime(60_000));
    expect(onDismiss).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Chưa lưu được.Hãy thử lại.');
    expect(screen.getByRole('status').querySelector('.toast__icon')?.getAttribute('data-tone')).toBe('error');
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(run).toHaveBeenCalledOnce();
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('a text dismiss control ("Để sau") replaces the ✕: one action plus the dismiss control', () => {
    const onDismiss = vi.fn();
    render(<Toast message="Đã có phiên bản mới." icon="update" sticky action={{ label: 'Tải lại', onAction: vi.fn() }} dismissLabel="Để sau" dismissText="Để sau" onDismiss={onDismiss} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Để sau', 'Tải lại']);
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe('useDelayedVisibility (skeleton timing)', () => {
  it('a load under 150ms never shows the skeleton', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ active }) => useDelayedVisibility(active), { initialProps: { active: true } });
    act(() => vi.advanceTimersByTime(149));
    expect(result.current).toBe(false);
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe(false);
  });

  it('a slower load shows it after 150ms and keeps it at least 300ms', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ active }) => useDelayedVisibility(active), { initialProps: { active: true } });
    act(() => vi.advanceTimersByTime(150));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(50));
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(249));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(false);
  });

  it('a load that outlasts the minimum hides at once', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ active }) => useDelayedVisibility(active), { initialProps: { active: true } });
    act(() => vi.advanceTimersByTime(150 + 400));
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(0));
    expect(result.current).toBe(false);
  });

  it('skeleton blocks are aria-hidden', () => {
    const { container } = render(
      <>
        <Skeleton width="40px" />
        <PageSkeleton />
      </>,
    );
    expect(container.querySelector('.skeleton')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByTestId('page-skeleton').getAttribute('aria-hidden')).toBe('true');
  });
});

describe('StepProgress', () => {
  it('numbers the steps; the current one has aria-current="step"; done and upcoming are marked', () => {
    render(<StepProgress label="Các bước thiết lập" steps={['Chọn sáo', 'Micro', 'Thổi thử']} current={1} doneLabel="Đã xong" />);
    const list = screen.getByRole('list', { name: 'Các bước thiết lập' });
    const steps = screen.getAllByRole('listitem');
    expect(list.tagName).toBe('OL');
    expect(steps).toHaveLength(3);
    expect(steps.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'current', 'upcoming']);
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    expect(steps[0].getAttribute('aria-current')).toBeNull();
    expect(steps[0].textContent).toBe('Chọn sáoĐã xong');
    expect(steps[1].textContent).toBe('2Micro');
    expect(steps[2].textContent).toBe('3Thổi thử');
  });
});

describe('Notice', () => {
  it('renders tone, title, body and action with the shared notice markup', () => {
    render(
      <Notice tone="err" title="Chưa lưu được" role="alert" action={<button type="button">Thử lại</button>}>
        <p>Hãy thử lại.</p>
      </Notice>,
    );
    const notice = screen.getByRole('alert');
    expect(notice.className).toBe('notice notice--err notice--inline');
    expect(notice.querySelector('.notice__title')?.textContent).toBe('Chưa lưu được');
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });
});

describe('TopBarSlot', () => {
  const bar = (variant: 'full' | 'lockup') => (
    <AppTopBar variant={variant} brandName="Gió Trúc" homeHref="#/library" nav={{ label: 'Điều hướng chính', items: [] }} />
  );

  it('portals its children into the lockup bar, inside the one banner landmark', () => {
    render(
      <>
        {bar('lockup')}
        <main>
          <TopBarSlot>
            <button type="button">Bỏ qua thiết lập</button>
          </TopBarSlot>
        </main>
      </>,
    );
    const banner = screen.getByRole('banner');
    expect(banner.querySelector('.app-top-bar__slot')?.textContent).toBe('Bỏ qua thiết lập');
    expect(screen.getByRole('main').textContent).toBe('');
    expect(screen.getAllByRole('banner')).toHaveLength(1);
  });

  it('renders nothing without a slot (the full bar has none)', () => {
    render(
      <>
        {bar('full')}
        <TopBarSlot>
          <span>x</span>
        </TopBarSlot>
      </>,
    );
    expect(document.querySelector('.app-top-bar__slot')).toBeNull();
    expect(screen.queryByText('x')).toBeNull();
  });
});

describe('LevelMeter and ListeningPill', () => {
  it('the meter has 5 decorative bars and starts empty and gated; levelOf maps rms on a dB scale', () => {
    render(<LevelMeter />);
    const meter = screen.getByTestId('level-meter');
    expect(meter.getAttribute('aria-hidden')).toBe('true');
    expect(meter.querySelectorAll('.level-meter__bar')).toHaveLength(5);
    expect(meter.dataset.level).toBe('0');
    expect(meter.dataset.gated).toBe('true');
    expect([0, 0.0005, 0.005, 0.05, 0.3, 1].map(levelOf)).toEqual([0, 0, 1, 3, 4, 5]);
  });

  it('the pill shows the word with a mic icon; paused stops the pulse', () => {
    const { rerender } = render(<ListeningPill label="Đang nghe" />);
    const pill = screen.getByTestId('listening-pill');
    expect(pill.textContent).toBe('Đang nghe');
    expect(pill.dataset.state).toBe('live');
    expect(pill.querySelector('svg')).toBeTruthy();
    rerender(<ListeningPill label="Đã tạm dừng" paused />);
    expect(screen.getByTestId('listening-pill').dataset.state).toBe('paused');
  });
});

describe('RangeStrip', () => {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const name = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
  const strip = (song: { low: number; high: number }, range = { low: 74, high: 98 }) =>
    render(<RangeStrip range={range} song={song} rangeLabel="Sáo · D5 – D7" songLabel="Bài · C5 – A5" tickLabel={name} label="Bài C5 – A5, 1 nốt ngoài tầm" />);

  it('is one labelled image with both bars, white-key ticks and the out-of-range span outlined', () => {
    const { container } = strip({ low: 72, high: 81 });
    const img = screen.getByRole('img', { name: 'Bài C5 – A5, 1 nốt ngoài tầm' });
    expect(img.querySelector('.range-strip__range')).toBeTruthy();
    expect(img.querySelector('.range-strip__song')).toBeTruthy();
    expect(screen.getByText('Sáo · D5 – D7')).toBeTruthy();
    expect(screen.getByText('Bài · C5 – A5')).toBeTruthy();
    // Ticks on white keys only, from below the lowest note to above the highest.
    const ticks = [...container.querySelectorAll('.range-strip__tick-label')].map((t) => t.textContent);
    expect(ticks.every((t) => !t!.includes('#'))).toBe(true);
    expect(ticks[0]).toBe('B4');
    expect(ticks[ticks.length - 1]).toBe('E7');
    expect(container.querySelectorAll('.range-strip__outside')).toHaveLength(1);
    // The outline covers the song bar's low end only.
    const out = container.querySelector('.range-strip__outside')!;
    const song = container.querySelector('.range-strip__song')!;
    expect(Number(out.getAttribute('x'))).toBeLessThan(Number(song.getAttribute('x')));
    expect(Number(out.getAttribute('x')) + Number(out.getAttribute('width'))).toBeLessThan(
      Number(song.getAttribute('x')) + Number(song.getAttribute('width')),
    );
  });

  it('no outline when the song fits; one at each end when it overflows both', () => {
    const fits = strip({ low: 76, high: 88 });
    expect(fits.container.querySelectorAll('.range-strip__outside')).toHaveLength(0);
    fits.unmount();
    const both = strip({ low: 60, high: 100 });
    expect(both.container.querySelectorAll('.range-strip__outside')).toHaveLength(2);
  });

  it('a wide span names only the C ticks so labels never collide', () => {
    const { container } = strip({ low: 36, high: 100 });
    const ticks = [...container.querySelectorAll('.range-strip__tick-label')].map((t) => t.textContent);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.every((t) => t!.startsWith('C'))).toBe(true);
    expect(container.querySelectorAll('.range-strip__tick').length).toBeGreaterThan(ticks.length);
  });
});

describe('Tabs', () => {
  function Harness() {
    const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
    return (
      <Tabs
        label="Mục"
        value={value}
        onChange={setValue}
        tabs={[
          { value: 'a', label: 'Hiển thị', content: <p>A</p> },
          { value: 'b', label: 'Thông tin', content: <p>B</p> },
          { value: 'c', label: 'Lần luyện', content: <p>C</p> },
        ]}
      />
    );
  }

  it('a labelled tablist; the selected tab is aria-selected, the only tab stop, and controls the visible panel', () => {
    render(<Harness />);
    expect(screen.getByRole('tablist', { name: 'Mục' })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    const panel = screen.getByRole('tabpanel');
    expect(panel.id).toBe(tabs[0].getAttribute('aria-controls'));
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(panel.textContent).toBe('A');
    fireEvent.click(tabs[2]);
    expect(screen.getByRole('tabpanel').textContent).toBe('C');
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
  });

  it('arrow keys rove and select, wrapping; Home and End jump', () => {
    render(<Harness />);
    const tab = (name: string) => screen.getByRole('tab', { name });
    tab('Hiển thị').focus();
    fireEvent.keyDown(tab('Hiển thị'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('Thông tin'));
    expect(tab('Thông tin').getAttribute('aria-selected')).toBe('true');
    expect(tab('Thông tin').tabIndex).toBe(0);
    fireEvent.keyDown(tab('Thông tin'), { key: 'End' });
    expect(document.activeElement).toBe(tab('Lần luyện'));
    fireEvent.keyDown(tab('Lần luyện'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('Hiển thị'));
    fireEvent.keyDown(tab('Hiển thị'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('Lần luyện'));
    fireEvent.keyDown(tab('Lần luyện'), { key: 'Home' });
    expect(tab('Hiển thị').getAttribute('aria-selected')).toBe('true');
  });
});
