/**
 * The data mode machine (AD-8): which adapter set serves user data, stamped
 * with epochs. A mode switch bumps the epoch and tells the other tabs, which
 * reload; a call that started under an older epoch is dropped as
 * `auth.sessionChanged`. Only `guest` and `unknown` are entered in this phase.
 */
import { appError, type AppError } from '../../core/errors';
import type { AdapterSet, DataMode, Epoch } from '../../core/ports';
import { err, type Result } from '../../core/result';

export const DATA_CHANNEL = 'flutepractice-data';

/**
 * Boot mode: a device last used signed in that starts offline can't reach its
 * data, so it runs `unknown` (in memory, nothing saved). Everything else is
 * `guest`, signed in or not, until the account library exists (story 42).
 */
export function chooseBootMode({ lastSignedIn, online }: { lastSignedIn: boolean; online: boolean }): DataMode {
  return lastSignedIn && !online ? 'unknown' : 'guest';
}

/** The message posted on a mode switch. */
export type ModeMessage = { type: 'mode'; epoch: Epoch };

/** The part of BroadcastChannel the machine uses (a fake in tests). */
export type Channel = {
  postMessage(message: ModeMessage): void;
  addEventListener(type: 'message', listener: (e: { data: unknown }) => void): void;
  close(): void;
};

export type ModeMachineDeps = {
  /** Builds the adapter set for a mode, or null when it has none yet (e.g. `remote` before story 42). */
  adapters: (mode: DataMode, userId: string | null) => AdapterSet | null;
  /** What another tab's switch triggers here. */
  reload?: () => void;
  /** Told whenever the epoch or adapter set changes. */
  onChange?: (epoch: Epoch, repos: AdapterSet | null) => void;
};

export type ModeMachine = {
  epoch(): Epoch;
  repos(): AdapterSet | null;
  /**
   * Sets the mode of this page alone (boot, or once the session is known). Bumps the epoch but does not post:
   * a tab opening must not reload the others.
   */
  start(mode: DataMode, userId?: string | null): void;
  /** Switches mode: bumps the epoch, swaps the adapter set and tells the other tabs. */
  switchTo(mode: DataMode, userId?: string | null): void;
  /**
   * Replaces the adapter set within the same mode (null: the database closed). Does not bump the
   * epoch: only a mode change (`start`, `switchTo`) drops in-flight calls as `auth.sessionChanged`.
   */
  replace(repos: AdapterSet | null): void;
  /** Listens for other tabs' switches (and posts ours) on `channel`. */
  connect(channel: Channel): void;
  /** Stamps the epoch, runs `op` on the current adapters, and drops the result if the epoch moved meanwhile. */
  run<T>(op: (repos: AdapterSet) => Promise<Result<T, AppError>>): Promise<Result<T, AppError>>;
  /** Stops listening to other tabs. */
  close(): void;
};

export function createModeMachine(deps: ModeMachineDeps): ModeMachine {
  let epoch: Epoch = { n: 0, mode: 'guest', userId: null };
  let repos: AdapterSet | null = null;
  let channel: Channel | null = null;

  function set(mode: DataMode, userId: string | null, next: AdapterSet | null) {
    epoch = { n: epoch.n + 1, mode, userId };
    repos = next;
    deps.onChange?.(epoch, repos);
  }

  return {
    epoch: () => epoch,
    repos: () => repos,
    start(mode, userId = null) {
      set(mode, userId, deps.adapters(mode, userId));
    },
    switchTo(mode, userId = null) {
      set(mode, userId, deps.adapters(mode, userId));
      channel?.postMessage({ type: 'mode', epoch });
    },
    replace(next) {
      repos = next;
      deps.onChange?.(epoch, repos);
    },
    connect(next) {
      channel?.close();
      channel = next;
      next.addEventListener('message', (e) => {
        const message = e.data as Partial<ModeMessage> | null;
        if (message?.type === 'mode') deps.reload?.();
      });
    },
    async run<T>(op: (repos: AdapterSet) => Promise<Result<T, AppError>>): Promise<Result<T, AppError>> {
      const stamped = epoch;
      const current = repos;
      if (!current) return err(appError('storage.write', 'no database'));
      let r: Result<T, AppError>;
      try {
        r = await op(current);
      } catch (e) {
        r = err(appError('storage.write', String(e)));
      }
      if (epoch.n !== stamped.n) return err(appError('auth.sessionChanged', `epoch ${stamped.n} → ${epoch.n}`));
      return r;
    },
    close() {
      channel?.close();
      channel = null;
    },
  };
}
