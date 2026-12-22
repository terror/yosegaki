import { appearance } from '@/lib/appearance';
import { applyTransaction, deltaToChanges } from '@/lib/changes';
import { toggleBold, toggleItalic } from '@/lib/format';
import { tableEditing } from '@/lib/table-editing';
import { defaultKeymap } from '@codemirror/commands';
import {
  Annotation,
  EditorState,
  type Extension,
  type StateEffect,
} from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import type { LoroDoc, LoroEventBatch, LoroText, UndoManager } from 'loro-crdt';

const EDITOR = 'editor';

export const synced = Annotation.define<boolean>();

const keepSelection = EditorState.transactionFilter.of((transaction) => {
  const { from, to } = transaction.newSelection.main;

  return from > to
    ? [transaction, { selection: { anchor: from }, sequential: true }]
    : transaction;
});

type Source = {
  doc: LoroDoc;
  text: LoroText;
  undoManager: UndoManager;
};

type Options = {
  effects?: () => StateEffect<unknown>[];
  extensions: Extension;
  onRestore?: () => void;
  readOnly?: boolean;
};

export function createTextView(
  parent: HTMLElement,
  { doc, text, undoManager }: Source,
  { effects, extensions, onRestore, readOnly = false }: Options
) {
  const undo = () => {
    undoManager.undo();
    return true;
  };

  const redo = () => {
    undoManager.redo();
    return true;
  };

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text.toString(),
      extensions: [
        EditorView.clipboardInputFilter.of((text) =>
          text.replaceAll(/\r\n?/g, '\n')
        ),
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
        EditorView.updateListener.of(({ transactions }) => {
          for (const transaction of transactions) {
            if (transaction.docChanged && !transaction.annotation(synced)) {
              applyTransaction(text, transaction);
              doc.commit({ origin: EDITOR });
            }
          }
        }),
        extensions,
        keepSelection,
        readOnly
          ? [
              EditorState.readOnly.of(true),
              EditorView.contentAttributes.of({ tabindex: '0' }),
              EditorView.editable.of(false),
              placeholder('Nothing here yet'),
            ]
          : [
              keymap.of([
                { key: 'Mod-z', preventDefault: true, run: undo, shift: redo },
                { key: 'Mod-y', preventDefault: true, run: redo },
                { key: 'Mod-b', preventDefault: true, run: toggleBold },
                { key: 'Mod-i', preventDefault: true, run: toggleItalic },
              ]),
              placeholder('Start writing'),
              tableEditing,
            ],
        keymap.of(defaultKeymap),
        appearance,
      ],
    }),
  });

  const applyEvent = ({ by, events, origin }: LoroEventBatch) => {
    const restored = by === 'local';

    if (restored && origin === EDITOR) {
      return;
    }

    if (restored) {
      onRestore?.();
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
          effects: effects?.(),
          ...(restored && { scrollIntoView: true, selection: { anchor: end } }),
        });
      }
    }
  };

  const unsubscribe = text.subscribe(applyEvent);

  return {
    destroy: () => {
      unsubscribe();
      view.destroy();
    },
    view,
  };
}
