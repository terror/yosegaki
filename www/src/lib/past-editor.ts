import { appearance } from '@/lib/appearance';
import { deltaToChanges } from '@/lib/changes';
import type { History } from '@/lib/history';
import { EditorState, type Extension } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
} from '@codemirror/view';

function decorate(view: EditorView, history: History): DecorationSet {
  return Decoration.set(
    view.visibleRanges.flatMap(({ from, to }) =>
      history.written(from, to).flatMap(({ author, from, to }) =>
        author.color
          ? Decoration.mark({
              attributes: {
                style: `background-color: var(--person-${author.color}-tint)`,
                title: author.name,
              },
            }).range(from, to)
          : []
      )
    )
  );
}

function authorship(history: History): Extension {
  return ViewPlugin.define(
    (view) => ({
      decorations: decorate(view, history),
      update({ docChanged, view, viewportChanged }) {
        if (docChanged || viewportChanged) {
          this.decorations = decorate(view, history);
        }
      },
    }),
    { decorations: ({ decorations }) => decorations }
  );
}

export function createPastEditor(parent: HTMLElement, history: History) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: history.text.toString(),
      extensions: [
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({
          'aria-label': 'Past version',
          tabindex: '0',
        }),
        EditorView.editable.of(false),
        appearance,
        authorship(history),
      ],
    }),
  });

  const unsubscribe = history.text.subscribe(({ events }) => {
    for (const { diff } of events) {
      if (diff.type === 'text') {
        view.dispatch({ changes: deltaToChanges(diff.diff) });
      }
    }
  });

  return () => {
    unsubscribe();
    view.destroy();
  };
}
