import { useEffect, useState } from 'react';
import { UploadIcon } from './icons';

export type DropZoneProps = {
  /** The heading shown while a file is dragged over the window, e.g. t('import.drop'). */
  title: string;
  /** The line under it: the accepted formats and size. */
  hint: string;
  /** Called with the first dropped file. */
  onFile: (file: File) => void;
};

const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/** Drag-and-drop is a fine-pointer interaction (EXPERIENCE.md): touch-first devices never see the overlay. */
const finePointer = (): boolean => typeof window.matchMedia !== 'function' || window.matchMedia('(pointer: fine)').matches;

/**
 * Global drop target (key-import mock): dragging a file anywhere over the
 * window shows a full-window overlay above the top bar (the stage at 92%, an
 * inset dashed jade box, an icon tile, a heading and the formats); dropping
 * hands the file over; dragging out hides it again. Only file drags react,
 * and the overlay shows on fine pointers only (a drop is still accepted).
 */
export function DropZone({ title, hint, onFile }: DropZoneProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Enter/leave fire for every child element crossed, so count the depth.
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      if (finePointer()) setVisible(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Depth only: Safari reports a null relatedTarget on every in-window dragleave.
      depth = Math.max(0, depth - 1);
      if (depth === 0) setVisible(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setVisible(false);
      const file = e.dataTransfer?.files[0];
      if (file) onFile(file);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFile]);

  if (!visible) return null;
  return (
    <div className="drop-overlay" data-testid="drop-zone">
      <div className="drop-overlay__box" />
      <div className="drop-overlay__content">
        <span className="drop-overlay__icon" aria-hidden="true">
          <UploadIcon />
        </span>
        <h2 className="drop-overlay__title">{title}</h2>
        <p className="drop-overlay__hint">{hint}</p>
      </div>
    </div>
  );
}
