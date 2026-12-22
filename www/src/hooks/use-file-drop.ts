import { useEffect, useState } from 'react';

export function useFileDrop(onFile: (file: File) => void): boolean {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault();
        setDragging(true);
      }
    };

    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) {
        setDragging(false);
      }
    };

    const drop = (event: DragEvent) => {
      setDragging(false);

      const file = event.dataTransfer?.files[0];

      if (file) {
        event.preventDefault();
        onFile(file);
      }
    };

    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);

    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [onFile]);

  return dragging;
}
