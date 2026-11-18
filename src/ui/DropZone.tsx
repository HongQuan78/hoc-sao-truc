import { useEffect, useState } from 'react';

export type DropZoneProps = {
  /** The invitation shown while a file is dragged over the window, e.g. t('import.drop'). */
  label: string;
  /** Called with the first dropped file. */
  onFile: (file: File) => void;
};

const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/**
 * Global drop target (DESIGN.md → drop-zone): dragging a file anywhere over
 * the window shows a full-window overlay; dropping hands the file over;
 * dragging out hides it again. Only file drags react.
 */
export function DropZone({ label, onFile }: DropZoneProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Enter/leave fire for every child element crossed, so count the depth.
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setVisible(true);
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
    <div className="drop-zone" data-testid="drop-zone">
      <p className="type-headline-md drop-zone__label">{label}</p>
    </div>
  );
}
