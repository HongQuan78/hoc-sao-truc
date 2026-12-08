import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const SKELETON_DELAY_MS = 150;
export const SKELETON_MIN_MS = 300;

/**
 * Whether a loading placeholder should be on screen (EXPERIENCE.md → Loading):
 * it appears only once `active` has lasted `delay` ms (so fast loads never
 * flash), and once shown it stays for at least `min` ms even if loading ends
 * sooner (so it never blinks).
 */
export function useDelayedVisibility(active: boolean, delay = SKELETON_DELAY_MS, min = SKELETON_MIN_MS): boolean {
  const [visible, setVisible] = useState(false);
  const shownAt = useRef(0);
  // Synced at commit, before passive effects: the show timer can fire after
  // loading ended but before this render's effects clean it up.
  const activeRef = useRef(active);
  useLayoutEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (active && !visible) {
      const id = setTimeout(() => {
        if (!activeRef.current) return;
        shownAt.current = Date.now();
        setVisible(true);
      }, delay);
      return () => clearTimeout(id);
    }
    if (!active && visible) {
      const left = min - (Date.now() - shownAt.current);
      const id = setTimeout(() => setVisible(false), Math.max(0, left));
      return () => clearTimeout(id);
    }
    return undefined;
  }, [active, visible, delay, min]);

  return visible;
}
