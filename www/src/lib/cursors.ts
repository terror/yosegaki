import type { RemoteCursor } from '@/lib/session';
import {
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from '@codemirror/view';

export const setCursors = StateEffect.define<RemoteCursor[]>();

class CaretWidget extends WidgetType {
  constructor(private readonly cursor: RemoteCursor) {
    super();
  }

  override eq(other: CaretWidget): boolean {
    return (
      this.cursor.color === other.cursor.color &&
      this.cursor.key === other.cursor.key &&
      this.cursor.name === other.cursor.name &&
      this.cursor.peer === other.cursor.peer
    );
  }

  override toDOM(): HTMLElement {
    const caret = document.createElement('span');

    caret.ariaHidden = 'true';
    caret.className = 'cm-person-caret';
    caret.style.setProperty('--person', `var(--person-${this.cursor.color})`);

    const flag = document.createElement('span');

    flag.className = 'cm-person-flag';
    flag.textContent = this.cursor.name;

    caret.append(flag);

    return caret;
  }
}

function decorate(cursors: RemoteCursor[]): DecorationSet {
  return Decoration.set(
    cursors.flatMap((cursor): Range<Decoration>[] => {
      const { anchor, color, head } = cursor;

      const caret = Decoration.widget({
        side: 1,
        widget: new CaretWidget(cursor),
      }).range(head);

      if (anchor === head) {
        return [caret];
      }

      const selection = Decoration.mark({
        attributes: {
          style: `background-color: var(--person-${color}-tint)`,
        },
      }).range(Math.min(anchor, head), Math.max(anchor, head));

      return [selection, caret];
    }),
    true
  );
}

const field = StateField.define<RemoteCursor[]>({
  create: () => [],
  provide: (field) =>
    EditorView.decorations.compute([field], (state) =>
      decorate(state.field(field))
    ),
  update(cursors, transaction) {
    const effect = transaction.effects.findLast((effect) =>
      effect.is(setCursors)
    );

    if (effect) {
      const { length } = transaction.newDoc;

      return effect.value.map((cursor) => ({
        ...cursor,
        anchor: Math.min(cursor.anchor, length),
        head: Math.min(cursor.head, length),
      }));
    }

    if (!transaction.docChanged) {
      return cursors;
    }

    return cursors.map((cursor) => ({
      ...cursor,
      anchor: transaction.changes.mapPos(cursor.anchor),
      head: transaction.changes.mapPos(cursor.head),
    }));
  },
});

const theme = EditorView.baseTheme({
  '.cm-person-caret': {
    backgroundColor: 'var(--person)',
    borderRadius: '1px',
    display: 'inline-block',
    height: '1.3em',
    margin: '0 -1px',
    pointerEvents: 'none',
    position: 'relative',
    textIndent: '0',
    verticalAlign: '-0.25em',
    width: '2px',
  },
  '.cm-person-flag': {
    animation: 'person-flag 2.2s ease-in forwards',
    backgroundColor: 'var(--person)',
    borderRadius: 'var(--radius-sm) var(--radius-sm) var(--radius-sm) 0',
    bottom: '100%',
    color: 'var(--person-foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--text-flag)',
    fontWeight: '500',
    left: '0',
    letterSpacing: '0',
    lineHeight: 'var(--text-flag--line-height)',
    padding: '0 6px',
    position: 'absolute',
    whiteSpace: 'nowrap',
    zIndex: '1',
  },
  '@keyframes person-flag': {
    '0%, 90%': { opacity: '1' },
    '100%': { opacity: '0' },
  },
});

export const cursors: Extension = [field, theme];
