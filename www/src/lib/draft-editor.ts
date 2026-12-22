import type { Draft } from '@/lib/draft';
import { imageUpload } from '@/lib/image-upload';
import { draftMarks, marks, setMarks } from '@/lib/marks';
import type { Person } from '@/lib/person';
import { spelling } from '@/lib/spelling';
import { createTextView } from '@/lib/text-view';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

export function createDraftEditor(
  parent: HTMLElement,
  draft: Draft,
  author: Person,
  documentId: string,
  extension: Extension = []
) {
  const { destroy, view } = createTextView(parent, draft, {
    extensions: [
      extension,
      EditorView.contentAttributes.of({ 'aria-label': 'Suggested text' }),
      imageUpload(documentId),
      marks,
      spelling,
    ],
  });

  const showMarks = () => {
    view.dispatch({
      effects: setMarks.of({
        marks: draftMarks(draft.getSnapshot().hunks, author),
      }),
    });
  };

  const unsubscribe = draft.subscribe(showMarks);

  showMarks();

  return {
    destroy() {
      unsubscribe();
      destroy();
    },
    view,
  };
}
