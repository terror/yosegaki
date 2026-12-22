import { Toolbar } from '@/components/toolbar';
import type { Draft } from '@/lib/draft';
import { createDraftEditor } from '@/lib/draft-editor';
import { createEditor } from '@/lib/editor';
import type { Session } from '@/lib/session';
import { useEffect, useRef } from 'react';

export function Editor({
  draft,
  session,
}: {
  draft: Draft | undefined;
  session: Session;
}) {
  const parent = useRef<HTMLDivElement>(null);

  const editor = useRef<ReturnType<typeof createEditor>>(null);

  const position = useRef({
    anchor: session.cursor,
    head: session.cursor,
    top: 0,
  });

  useEffect(() => {
    const current = draft
      ? createDraftEditor(parent.current!, draft, session.review.author())
      : createEditor(parent.current!, session);

    editor.current = current;

    const { anchor, head, top } = position.current;

    const { length } = current.view.state.doc;

    current.view.dispatch({
      selection: {
        anchor: Math.min(anchor, length),
        head: Math.min(head, length),
      },
    });

    current.view.scrollDOM.scrollTop = top;

    if (matchMedia('(pointer: fine)').matches) {
      current.view.focus();
    }

    return () => {
      const { anchor, head } = current.view.state.selection.main;

      position.current = {
        anchor,
        head,
        top: current.view.scrollDOM.scrollTop,
      };

      editor.current = null;
      current.destroy();
    };
  }, [draft, session]);

  return (
    <div className='flex min-w-0 flex-1 flex-col'>
      <div className='min-h-0 flex-1' ref={parent} />
      {!session.viewing && (
        <Toolbar
          onComment={
            draft
              ? undefined
              : () => {
                  session.compose();
                }
          }
          onRun={(command) => {
            if (editor.current) {
              command(editor.current.view);
            }
          }}
        />
      )}
    </div>
  );
}
