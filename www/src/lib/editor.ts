import { cursors, setCursors } from '@/lib/cursors';
import { imageUpload } from '@/lib/image-upload';
import { type Mark, marks, proposedMarks, setMarks } from '@/lib/marks';
import { selectionMenu } from '@/lib/selection-menu';
import type { Session } from '@/lib/session';
import { spelling } from '@/lib/spelling';
import { createTextView, synced } from '@/lib/text-view';
import type { Extension, Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';

const TITLE_LINES = 20;

const SCROLL_MARGIN = 96;

function documentTitle(doc: Text): string {
  for (const line of doc.iterLines(1, Math.min(doc.lines, TITLE_LINES) + 1)) {
    const title = line
      .replace(/^#+\s+/, '')
      .replaceAll(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .trim();

    if (title) {
      return title;
    }
  }

  return '';
}

function reviewMarks({ review }: Session): Mark[] {
  const { comments, composing, suggestions } = review.getSnapshot();

  const self = review.author();

  return [
    ...comments
      .filter(({ resolved }) => !resolved)
      .map(({ author, from, id, to }) => ({
        author,
        from,
        id,
        kind: 'comment' as const,
        to,
      })),
    ...(composing
      ? [
          {
            author: self,
            from: composing.from,
            kind: 'comment' as const,
            to: composing.to,
          },
        ]
      : []),
    ...suggestions.flatMap(({ author, hunks, id }) =>
      proposedMarks(hunks, author, id)
    ),
  ];
}

export function createEditor(
  parent: HTMLElement,
  session: Session,
  extension: Extension = []
) {
  const { presence, review } = session;

  const compose = () => {
    session.compose();
    return true;
  };

  const suggest = () => {
    review.suggest();
  };

  const unfollow = () => {
    session.follow(undefined);
    return false;
  };

  let { alone, following, resting } = session.getSnapshot();

  const cursorEffects = (y: 'center' | 'nearest' = 'nearest') => {
    const cursors = session.cursors();

    const followed = cursors.find(({ peer }) => peer === following);

    return [
      setCursors.of(cursors),
      ...(followed
        ? [
            EditorView.scrollIntoView(followed.head, {
              y,
              yMargin: SCROLL_MARGIN,
            }),
          ]
        : []),
    ];
  };

  const { destroy, view } = createTextView(parent, session, {
    effects: cursorEffects,
    extensions: [
      extension,
      spelling,
      EditorView.contentAttributes.of({ 'aria-label': 'Document' }),
      EditorView.domEventHandlers({
        click({ target }) {
          const mark =
            target instanceof Element
              ? target.closest<HTMLElement>('[data-mark]')
              : null;

          review.activate(mark?.dataset.mark);
        },
        mousedown: unfollow,
        touchmove: unfollow,
        wheel: unfollow,
      }),
      EditorView.updateListener.of((update) => {
        const local = update.transactions.filter(
          (transaction) => !transaction.annotation(synced)
        );

        const edited = local.some(({ docChanged }) => docChanged);

        if (
          edited ||
          local.some((transaction) => transaction.isUserEvent('select'))
        ) {
          unfollow();
        }

        if (edited) {
          session.sign();
        }

        if (update.docChanged) {
          session.setTitle(documentTitle(update.state.doc));
        }

        if (update.selectionSet || edited) {
          const { anchor, head } = update.state.selection.main;
          session.select(anchor, head);
        }
      }),
      cursors,
      marks,
      session.viewing
        ? []
        : [
            imageUpload(session.documentId),
            keymap.of([
              { key: 'Mod-Alt-m', preventDefault: true, run: compose },
            ]),
            selectionMenu([
              { label: 'Comment', run: compose },
              { label: 'Suggest an edit', run: suggest },
            ]),
          ],
    ],
    onRestore: unfollow,
    readOnly: session.viewing,
  });

  let { active } = review.getSnapshot();

  const showMarks = () => {
    const { active: next } = review.getSnapshot();

    const value = reviewMarks(session);

    const target =
      next !== active &&
      value.find(({ id }) => id !== undefined && id === next);

    active = next;

    view.dispatch({
      effects: [
        setMarks.of({ active, marks: value }),
        ...(target
          ? [
              EditorView.scrollIntoView(
                Math.min(target.from, view.state.doc.length),
                { yMargin: SCROLL_MARGIN }
              ),
            ]
          : []),
      ],
    });
  };

  const unsubscribers = [
    presence.subscribe(({ by }) => {
      if (by !== 'local') {
        view.dispatch({ effects: cursorEffects() });
      }
    }),
    review.subscribe(showMarks),
    session.subscribe(() => {
      const next = session.getSnapshot();

      if (next.alone !== alone || next.resting !== resting) {
        ({ alone, resting } = next);

        view.dispatch({ effects: setCursors.of(session.cursors()) });
      }

      if (next.following !== following) {
        ({ following } = next);

        if (following) {
          view.dispatch({ effects: cursorEffects('center') });
        }
      }
    }),
  ];

  session.setTitle(documentTitle(view.state.doc));

  session.select(0, 0);

  view.dispatch({ effects: setCursors.of(session.cursors()) });

  showMarks();

  return {
    destroy() {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }

      destroy();
    },
    view,
  };
}
