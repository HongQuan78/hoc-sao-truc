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
