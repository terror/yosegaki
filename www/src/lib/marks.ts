import type { Hunk } from '@/lib/hunks';
import type { Person } from '@/lib/person';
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

export type Mark = {
  author: Person;
  from: number;
  id?: string;
  kind: 'added' | 'comment' | 'removed';
  text?: string;
  to: number;
};

type Marks = {
  active?: string;
  marks: Mark[];
};

const TAGS = { added: 'ins', comment: 'span', removed: 'del' } as const;

export const setMarks = StateEffect.define<Marks>();

function attributes({ author, id }: Mark): Record<string, string> {
  return {
    ...(id && { 'data-mark': id }),
    style: `--person: var(--person-${author.color}); --person-tint: var(--person-${author.color}-tint)`,
    title: author.name,
  };
}

class TextWidget extends WidgetType {
  constructor(
    private readonly mark: Mark,
    private readonly className: string
  ) {
    super();
  }

  override eq(other: TextWidget): boolean {
    return (
      this.className === other.className &&
      this.mark.author.color === other.mark.author.color &&
      this.mark.author.name === other.mark.author.name &&
      this.mark.id === other.mark.id &&
      this.mark.kind === other.mark.kind &&
      this.mark.text === other.mark.text
    );
  }

  override ignoreEvent(): boolean {
    return false;
  }

  override toDOM(): HTMLElement {
    const element = document.createElement(TAGS[this.mark.kind]);

    element.className = this.className;
    element.textContent = this.mark.text ?? '';

    for (const [name, value] of Object.entries(attributes(this.mark))) {
      element.setAttribute(name, value);
    }

    return element;
  }
}

function decorate({ active, marks }: Marks): DecorationSet {
  return Decoration.set(
    marks.flatMap((mark): Range<Decoration>[] => {
      const { from, id, kind, text, to } = mark;

      const classes = [
        `cm-${kind}`,
        id !== undefined && id === active && 'cm-mark-active',
      ]
        .filter(Boolean)
        .join(' ');

      if (text !== undefined) {
        return [
          Decoration.widget({
            side: 1,
            widget: new TextWidget(mark, classes),
          }).range(to),
        ];
      }

      return from < to
        ? [
            Decoration.mark({
              attributes: attributes(mark),
              class: classes,
              tagName: TAGS[kind],
            }).range(from, to),
          ]
        : [];
    }),
    true
  );
}

export const marksField = StateField.define<Marks>({
  create: () => ({ marks: [] }),
  provide: (field) =>
    EditorView.decorations.compute([field], (state) =>
      decorate(state.field(field))
    ),
  update(value, transaction) {
    const effect = transaction.effects.findLast((effect) =>
      effect.is(setMarks)
    );

    if (effect) {
      const { length } = transaction.newDoc;

      return {
        ...effect.value,
        marks: effect.value.marks.map((mark) => ({
          ...mark,
          from: Math.min(mark.from, length),
          to: Math.min(mark.to, length),
        })),
      };
    }

    if (!transaction.docChanged || value.marks.length === 0) {
      return value;
    }

    return {
      ...value,
      marks: value.marks.map((mark) => {
        const from = transaction.changes.mapPos(mark.from, 1);

        return {
          ...mark,
          from,
          to: Math.max(from, transaction.changes.mapPos(mark.to, -1)),
        };
      }),
    };
  },
});

const theme = EditorView.baseTheme({
  '.cm-added': {
    backgroundColor: 'var(--person-tint)',
    textDecoration: 'underline 2px var(--person)',
    textUnderlineOffset: '4px',
    whiteSpace: 'pre-wrap',
  },
  '.cm-comment': {
    backgroundColor: 'var(--person-tint)',
    borderRadius: '2px',
  },
  '.cm-comment.cm-mark-active': {
    boxShadow: '0 2px 0 var(--person)',
  },
  '.cm-removed': {
    color: 'var(--muted-foreground)',
    textDecoration: 'line-through 2px var(--person)',
    whiteSpace: 'pre-wrap',
  },
  '.cm-removed.cm-mark-active': {
    backgroundColor: 'var(--person-tint)',
  },
});

export function proposedMarks(
  hunks: Hunk[],
  author: Person,
  id: string
): Mark[] {
  return hunks.flatMap(({ from, insert, to }): Mark[] => [
    ...(from < to ? [{ author, from, id, kind: 'removed' as const, to }] : []),
    ...(insert
      ? [{ author, from: to, id, kind: 'added' as const, text: insert, to }]
      : []),
  ]);
}

export function draftMarks(hunks: Hunk[], author: Person): Mark[] {
  let shift = 0;

  return hunks.flatMap((hunk): Mark[] => {
    const { insert, removed } = hunk;

    const from = hunk.from + shift;

    shift += insert.length - removed.length;

    return [
      ...(removed
        ? [{ author, from, kind: 'removed' as const, text: removed, to: from }]
        : []),
      ...(insert
        ? [{ author, from, kind: 'added' as const, to: from + insert.length }]
        : []),
    ];
  });
}

export const marks: Extension = [marksField, theme];
