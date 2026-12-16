import { create } from 'zustand';

export type ToastAction = { label: string; run: () => void };

/** The leading icon tile (key-states-errors mock): jade for an update, neutral for offline, red for a failure. */
export type ToastTone = 'update' | 'offline' | 'error';

export type ToastItem = {
  id: number;
  /** One sentence, already translated: what happened. */
  message: string;
  /** Optional second sentence in the muted colour: what to do (or why it is fine). */
  detail?: string;
  /** At most one action (EXPERIENCE.md → toasts). */
  action?: ToastAction;
  /**
   * Sticky toasts never count down and their action does not dismiss them:
   * the owner dismisses them (update ready, save failed).
   */
  sticky?: boolean;
  /** A text label for the dismiss control in place of the ✕ ("Để sau"). */
  dismissLabel?: string;
  /** Called when the learner dismisses it (✕, "Để sau" or the countdown). */
  onDismiss?: () => void;
  /** Leading icon tile; none when absent. */
  tone?: ToastTone;
  /**
   * Dedupe key: a `show` with a key already in the queue replaces that item in
   * place (keeping its id, so the one on screen does not restart) rather than queueing another.
   */
  key?: string;
};

export type ToastInput = Omit<ToastItem, 'id'>;

type ToastState = {
  /** Waiting toasts, oldest first; `queue[0]` is the one on screen unless held. */
  queue: ToastItem[];
  /** True while a practice run or lesson defers toasts (AD-15); they wait in the queue. */
  held: boolean;
  show: (toast: ToastInput) => number;
  /** Removes a toast (the shown one, or a waiting one); the next one in the queue shows. */
  dismiss: (id: number) => void;
  /** Removes the toast with this key, shown or waiting; a no-op when there is none. */
  dismissKey: (key: string) => void;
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
    let id = nextId;
    set((s) => {
      const at = toast.key === undefined ? -1 : s.queue.findIndex((t) => t.key === toast.key);
      if (at >= 0) {
        id = s.queue[at].id;
        const queue = [...s.queue];
        queue[at] = { ...toast, id };
        return { queue };
      }
      nextId++;
      return { queue: [...s.queue, { ...toast, id }] };
    });
    return id;
  },
  dismiss: (id) => set((s) => ({ queue: s.queue.filter((t) => t.id !== id) })),
  dismissKey: (key) =>
    set((s) => (s.queue.some((t) => t.key === key) ? { queue: s.queue.filter((t) => t.key !== key) } : s)),
  hold: (held) => set({ held }),
  clear: () => set({ queue: [] }),
}));

/** The toast on screen now, or null (none queued, or held). */
export const selectCurrentToast = (s: Pick<ToastState, 'queue' | 'held'>): ToastItem | null =>
  s.held ? null : (s.queue[0] ?? null);

/** Non-hook API for callers outside React render. */
export const toast = {
  show: (t: ToastInput) => useToastStore.getState().show(t),
  dismiss: (id: number) => useToastStore.getState().dismiss(id),
  dismissKey: (key: string) => useToastStore.getState().dismissKey(key),
  hold: (held: boolean) => useToastStore.getState().hold(held),
};
