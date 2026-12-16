import { useEffect } from 'react';
import { usePracticeStore } from '../practice/store';
import { usePwaStore } from '../stores/pwa-store';
import { toast } from '../toast/toast-store';

/**
 * Holds every toast while a practice run is `running` or a lesson is open
 * (EXPERIENCE.md → Toast: it waits until the run ends), and tells the PWA
 * store about the run so the update toast obeys the same rule (AD-15).
 */
export function useToastHold(): void {
  const running = usePracticeStore((s) => s.status === 'running');
  const lessonActive = usePwaStore((s) => s.lessonActive);
  useEffect(() => {
    usePwaStore.getState().setPracticeActive(running);
  }, [running]);
  useEffect(() => {
    toast.hold(running || lessonActive);
  }, [running, lessonActive]);
}
