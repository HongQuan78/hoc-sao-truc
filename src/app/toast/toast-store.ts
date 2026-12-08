import { create } from 'zustand';

export type ToastAction = { label: string; run: () => void };

export type ToastItem = {
  id: number;
  /** One sentence, already translated. */
  message: string;
  /** At most one action (EXPERIENCE.md → toasts). */
  action?: ToastAction;
};

type ToastState = {
  /** Waiting toasts, oldest first; `queue[0]` is the one on screen unless held. */
  queue: ToastItem[];
  /** True while a practice run or lesson defers toasts (AD-15); they wait in the queue. */
  held: boolean;
  show: (toast: Omit<ToastItem, 'id'>) => number;
  /** Removes a toast (the shown one, or a waiting one); the next one in the queue shows. */
  dismiss: (id: number) => void;
  hold: (held: boolean) => void;
  clear: () => void;
};

let nextId = 1;

/**
 * Toasts show one at a time: a FIFO queue whose head is on screen. The UI
 * (ui/Toast via ToastHost) owns the 5s countdown and calls `dismiss`.
 */
export const useToastStore = create<ToastState>((set) => ({
  queue: [],
  held: false,
  show: (toast) => {
    const id = nextId++;
    set((s) => ({ queue: [...s.queue, { ...toast, id }] }));
    return id;
  },
  dismiss: (id) => set((s) => ({ queue: s.queue.filter((t) => t.id !== id) })),
  hold: (held) => set({ held }),
  clear: () => set({ queue: [] }),
}));

/** The toast on screen now, or null (none queued, or held). */
export const selectCurrentToast = (s: Pick<ToastState, 'queue' | 'held'>): ToastItem | null =>
  s.held ? null : (s.queue[0] ?? null);

/** Non-hook API for callers outside React render. */
export const toast = {
  show: (t: Omit<ToastItem, 'id'>) => useToastStore.getState().show(t),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
  hold: (held: boolean) => useToastStore.getState().hold(held),
};
