import { afterEach, describe, expect, it } from 'vitest';
import { selectCurrentToast, toast, useToastStore } from './toast-store';

afterEach(() => useToastStore.setState({ queue: [], held: false }));

const current = () => selectCurrentToast(useToastStore.getState());

describe('toast store', () => {
  it('queues toasts and shows them one at a time, oldest first', () => {
    const a = toast.show({ message: 'a' });
    const b = toast.show({ message: 'b' });
    expect(current()?.message).toBe('a');
    toast.dismiss(a);
    expect(current()?.message).toBe('b');
    toast.dismiss(b);
    expect(current()).toBeNull();
  });

  it('a waiting toast can be dismissed before it shows', () => {
    toast.show({ message: 'a' });
    const b = toast.show({ message: 'b' });
    toast.dismiss(b);
    expect(useToastStore.getState().queue.map((t) => t.message)).toEqual(['a']);
  });

  it('hold(true) defers every toast until hold(false); nothing is lost', () => {
    toast.hold(true);
    toast.show({ message: 'Có bản mới.', action: { label: 'Tải lại', run: () => {} } });
    expect(current()).toBeNull();
    toast.hold(false);
    expect(current()?.message).toBe('Có bản mới.');
    expect(current()?.action?.label).toBe('Tải lại');
  });
});

describe('toast store — keyed and sticky toasts (story 34)', () => {
  it('a show with a key already queued replaces that item in place, keeping its id (no stacking)', () => {
    toast.show({ message: 'a' });
    const first = toast.show({ key: 'save-failed', sticky: true, message: 'Chưa lưu được.' });
    const again = toast.show({ key: 'save-failed', sticky: true, message: 'Chưa lưu được.', detail: 'Hãy thử lại.' });
    expect(again).toBe(first);
    const queue = useToastStore.getState().queue;
    expect(queue).toHaveLength(2);
    expect(queue[1]).toMatchObject({ id: first, key: 'save-failed', sticky: true, detail: 'Hãy thử lại.' });
  });

  it('dismissKey removes the keyed toast, shown or waiting, and is a no-op without one', () => {
    toast.show({ key: 'offline', message: 'Bạn đang ngoại tuyến.' });
    toast.show({ key: 'update', message: 'Đã có phiên bản mới.' });
    toast.dismissKey('update');
    expect(useToastStore.getState().queue.map((t) => t.key)).toEqual(['offline']);
    toast.dismissKey('offline');
    expect(current()).toBeNull();
    const before = useToastStore.getState();
    toast.dismissKey('missing');
    expect(useToastStore.getState()).toBe(before);
  });
});
