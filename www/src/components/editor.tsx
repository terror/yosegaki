import { Toolbar } from '@/components/toolbar';
import { createEditor } from '@/lib/editor';
import type { Session } from '@/lib/session';
import { useEffect, useRef } from 'react';

export function Editor({ session }: { session: Session }) {
  const parent = useRef<HTMLDivElement>(null);

  const editor = useRef<ReturnType<typeof createEditor>>(null);

  useEffect(() => {
    const current = createEditor(parent.current!, session);

    editor.current = current;

    if (matchMedia('(pointer: fine)').matches) {
      current.view.focus();
    }

    return () => {
      editor.current = null;
      current.destroy();
    };
  }, [session]);

  return (
    <>
      <div className='min-h-0 flex-1' ref={parent} />
      <Toolbar
        onRun={(command) => {
          if (editor.current) {
            command(editor.current.view);
          }
        }}
      />
    </>
  );
}
