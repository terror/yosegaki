import { TableHandles } from '@/components/table-handles';
import { Toolbar } from '@/components/toolbar';
import type { Draft } from '@/lib/draft';
import { createDraftEditor } from '@/lib/draft-editor';
import { createEditor } from '@/lib/editor';
import { insertImages } from '@/lib/image-upload';
import type { Session } from '@/lib/session';
import { TableControls } from '@/lib/table-controls';
import { insertTable } from '@/lib/table-editing';
import type { Command } from '@codemirror/view';
import {
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export type EditorHandle = {
  addTable: () => void;
};

export function Editor({
  draft,
  handle,
  picker,
  session,
}: {
  draft: Draft | undefined;
  handle: RefObject<EditorHandle | null>;
  picker: RefObject<HTMLInputElement | null>;
  session: Session;
}) {
  const parent = useRef<HTMLDivElement>(null);

  const editor = useRef<ReturnType<typeof createEditor>>(null);

  const [controls] = useState(() => new TableControls());

  const position = useRef({
    anchor: session.cursor,
    head: session.cursor,
    top: 0,
  });

  useEffect(() => {
    const current = draft
      ? createDraftEditor(
          parent.current!,
          draft,
          session.review.author(),
          session.documentId,
          controls.extension
        )
      : createEditor(
          parent.current!,
          session,
          session.viewing ? [] : controls.extension
        );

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
  }, [controls, draft, session]);

  const run = (command: Command) => {
    if (editor.current) {
      command(editor.current.view);
    }
  };

  useImperativeHandle(handle, () => ({
    addTable: () => {
      run(insertTable);
      editor.current?.view.focus();
    },
  }));

  return (
    <div className='flex min-w-0 flex-1 flex-col'>
      <div className='min-h-0 flex-1' ref={parent} />
      <TableHandles controls={controls} />
      <input
        accept='image/*'
        aria-label='Image files'
        hidden
        multiple
        onChange={(event) => {
          if (editor.current) {
            insertImages(editor.current.view, event.target.files ?? []);
            editor.current.view.focus();
          }

          event.target.value = '';
        }}
        ref={picker}
        type='file'
      />
      {!session.viewing && (
        <Toolbar
          onImage={() => {
            picker.current?.click();
          }}
          onComment={
            draft
              ? undefined
              : () => {
                  session.compose();
                }
          }
          onRun={run}
        />
      )}
    </div>
  );
}
