import { applyTransaction, deltaToChanges } from '@/lib/changes';
import { cursors, setCursors } from '@/lib/cursors';
import type { Session } from '@/lib/session';
import { defaultKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { Annotation, EditorState, type Text } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import type { LoroEventBatch } from 'loro-crdt';

const TITLE_LINES = 20;

const synced = Annotation.define<boolean>();

const highlightStyle = HighlightStyle.define([
  {
    fontSize: 'var(--text-title)',
    fontWeight: '600',
    letterSpacing: 'var(--text-title--letter-spacing)',
    lineHeight: 'var(--text-title--line-height)',
    tag: tags.heading1,
  },
  {
    fontSize: 'var(--text-heading)',
    fontWeight: '600',
    letterSpacing: 'var(--text-heading--letter-spacing)',
    lineHeight: 'var(--text-heading--line-height)',
    tag: tags.heading2,
  },
  { fontWeight: '600', tag: tags.heading },
  { fontWeight: '600', tag: tags.strong },
  { fontStyle: 'italic', tag: tags.emphasis },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, textDecoration: 'underline' },
  { fontFamily: 'var(--font-mono)', fontSize: '0.9em', tag: tags.monospace },
  {
    color: 'var(--muted-foreground)',
    tag: [tags.contentSeparator, tags.processingInstruction, tags.quote],
  },
]);

const theme = EditorView.theme({
  '&': { backgroundColor: 'transparent', height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': {
    caretColor: 'var(--foreground)',
    margin: '0 auto',
    maxWidth: '680px',
    padding: '56px 24px 96px',
  },
  '.cm-line': { padding: '0' },
  '.cm-placeholder': { color: 'var(--muted-foreground)' },
  '.cm-scroller': {
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--text-body)',
    lineHeight: 'var(--text-body--line-height)',
  },
});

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

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text.toString(),
      extensions: [
        EditorState.lineSeparator.of('\n'),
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
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          const local = update.transactions.filter(
            (transaction) => !transaction.annotation(synced)
          );

          for (const transaction of local) {
            if (transaction.docChanged) {
              applyTransaction(text, transaction);
              doc.commit();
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
        cursors,
        keymap.of([
          { key: 'Mod-z', preventDefault: true, run: undo, shift: redo },
          { key: 'Mod-y', preventDefault: true, run: redo },
          ...defaultKeymap,
        ]),
        markdown({ base: markdownLanguage, completeHTMLTags: false }),
        placeholder('Start writing'),
        syntaxHighlighting(highlightStyle),
        theme,
      ],
    }),
  });

  const applyEvent = ({ by, events, origin }: LoroEventBatch) => {
    const restored = by === 'local' && origin === 'undo';

    if (by === 'local' && !restored) {
      return;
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
          effects: setCursors.of(session.cursors()),
          ...(restored && { scrollIntoView: true, selection: { anchor: end } }),
        });
      }
    }
  };

  const unsubscribers = [
    text.subscribe(applyEvent),
    presence.subscribe(({ by }) => {
      if (by !== 'local') {
        view.dispatch({ effects: setCursors.of(session.cursors()) });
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
