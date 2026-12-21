import { createEditor } from '@/lib/editor';
import type { Session } from '@/lib/session';
import { useEffect, useRef } from 'react';

export function Editor({ session }: { session: Session }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const editor = createEditor(ref.current!, session);

    editor.view.focus();

    return () => {
      editor.destroy();
    };
  }, [session]);

  return <div className='min-h-0 flex-1' ref={ref} />;
}
