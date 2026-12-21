import { appearance } from '@/lib/appearance';
import { applyTransaction, deltaToChanges } from '@/lib/changes';
import { cursors, setCursors } from '@/lib/cursors';
import { toggleBold, toggleItalic } from '@/lib/format';
import type { Session } from '@/lib/session';
import { defaultKeymap } from '@codemirror/commands';
import { Annotation, EditorState, type Text } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import type { LoroEventBatch } from 'loro-crdt';

const TITLE_LINES = 20;

const EDITOR = 'editor';

const FOLLOW_MARGIN = 96;

const synced = Annotation.define<boolean>();

function documentTitle(doc: Text): string {
  for (const line of doc.iterLines(1, Math.min(doc.lines, TITLE_LINES) + 1)) {
    const title = line.replace(/^#+\s+/, '').trim();

    if (title) {
      return title;
    }
  }

  return '';
}

export function createEditor(parent: HTMLElement, session: Session) {
  const { doc, presence, text, undoManager } = session;

  const undo = () => {
    undoManager.undo();
    return true;
  };

  const redo = () => {
    undoManager.redo();
    return true;
  };

  const unfollow = () => {
    session.follow(undefined);
    return false;
  };

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text.toString(),
      extensions: [
        EditorView.clipboardInputFilter.of((text) =>
          text.replaceAll(/\r\n?/g, '\n')
        ),
        EditorView.contentAttributes.of({ 'aria-label': 'Document' }),
        EditorView.domEventHandlers({
          beforeinput(event) {
            const command = { historyRedo: redo, historyUndo: undo }[
              event.inputType
            ];

            if (!command) {
              return false;
            }

            event.preventDefault();

            return command();
          },
        }),
        EditorView.domEventHandlers({
          mousedown: unfollow,
          touchmove: unfollow,
          wheel: unfollow,
        }),
        EditorView.updateListener.of((update) => {
          const local = update.transactions.filter(
            (transaction) => !transaction.annotation(synced)
          );

          for (const transaction of local) {
            if (transaction.docChanged || transaction.isUserEvent('select')) {
              unfollow();
            }

            if (transaction.docChanged) {
              applyTransaction(text, transaction);
              doc.commit({ origin: EDITOR });
              session.sign();
            }
          }

          if (update.docChanged) {
            session.setTitle(documentTitle(update.state.doc));
          }

          if (
            update.selectionSet ||
            local.some(({ docChanged }) => docChanged)
          ) {
            const { anchor, head } = update.state.selection.main;
            session.select(anchor, head);
          }
        }),
        appearance,
        cursors,
        keymap.of([
          { key: 'Mod-z', preventDefault: true, run: undo, shift: redo },
          { key: 'Mod-y', preventDefault: true, run: redo },
          { key: 'Mod-b', preventDefault: true, run: toggleBold },
          { key: 'Mod-i', preventDefault: true, run: toggleItalic },
          ...defaultKeymap,
        ]),
        placeholder('Start writing'),
      ],
    }),
  });

  let { following } = session.getSnapshot();

  const cursorEffects = (y: 'center' | 'nearest') => {
    const cursors = session.cursors();

    const followed = cursors.find(({ peer }) => peer === following);

    return [
      setCursors.of(cursors),
      ...(followed
        ? [
            EditorView.scrollIntoView(followed.head, {
              y,
              yMargin: FOLLOW_MARGIN,
            }),
          ]
        : []),
    ];
  };

  const applyEvent = ({ by, events, origin }: LoroEventBatch) => {
    const restored = by === 'local';

    if (restored && origin === EDITOR) {
      return;
    }

    if (restored) {
      unfollow();
    }

    for (const { diff } of events) {
      if (diff.type === 'text') {
        const changes = view.state.changes(deltaToChanges(diff.diff));

        let end = 0;

        changes.iterChangedRanges((_fromA, _toA, _fromB, toB) => {
          end = toB;
        });

        view.dispatch({
          annotations: synced.of(true),
          changes,
          effects: cursorEffects('nearest'),
          ...(restored && { scrollIntoView: true, selection: { anchor: end } }),
        });
      }
    }
  };

  const unsubscribers = [
    text.subscribe(applyEvent),
    presence.subscribe(({ by }) => {
      if (by !== 'local') {
        view.dispatch({ effects: cursorEffects('nearest') });
      }
    }),
    session.subscribe(() => {
      const { following: next } = session.getSnapshot();

      if (next !== following) {
        following = next;

        if (following) {
          view.dispatch({ effects: cursorEffects('center') });
        }
      }
    }),
  ];

  session.setTitle(documentTitle(view.state.doc));

  session.select(0, 0);

  view.dispatch({ effects: setCursors.of(session.cursors()) });

  return {
    destroy() {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }

      view.destroy();
    },
    view,
  };
}
