import type { Draft } from '@/lib/draft';
import { draftMarks, marks, setMarks } from '@/lib/marks';
import type { Person } from '@/lib/person';
import { createTextView } from '@/lib/text-view';
import { EditorView } from '@codemirror/view';

export function createDraftEditor(
  parent: HTMLElement,
  draft: Draft,
  author: Person
) {
  const { destroy, view } = createTextView(parent, draft, {
    extensions: [
      EditorView.contentAttributes.of({ 'aria-label': 'Suggested text' }),
      marks,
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
