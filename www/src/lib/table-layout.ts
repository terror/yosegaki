import {
  clamp,
  findPlace,
  isWithin,
  type Place,
  readTables,
  type Table,
} from '@/lib/table';
import { syntaxTree } from '@codemirror/language';
import {
  type EditorState,
  type Extension,
  type Range,
  StateField,
} from '@codemirror/state';
import {
  BlockWrapper,
  Decoration,
  type DecorationSet,
  EditorView,
} from '@codemirror/view';

type Layout = {
  atoms: DecorationSet;
  cells: DecorationSet;
  hidden: DecorationSet;
  sources: Table[];
  tables: Table[];
  wrappers: ReturnType<typeof BlockWrapper.set>;
};

const hide = Decoration.replace({});

const wrapper = BlockWrapper.create({
  attributes: { class: 'cm-table', role: 'table' },
  tagName: 'div',
});

function lineClass(header: boolean): Decoration {
  return Decoration.line({
    attributes: { role: 'row' },
    class: header ? 'cm-table-header' : 'cm-table-row',
  });
}

function push(ranges: Range<Decoration>[], from: number, to: number): void {
  if (from < to) {
    ranges.push(hide.range(from, to));
  }
}

function layOut(state: EditorState): Layout {
  const { doc, readOnly, selection } = state;

  const all = readTables(state);

  const isSource = ({ delimiter }: Table) =>
    !readOnly && isWithin(selection.main.head, delimiter);

  const tables = all.filter((table) => !isSource(table));

  const atoms: Range<Decoration>[] = [];
  const cells: Range<Decoration>[] = [];
  const hidden: Range<Decoration>[] = [];

  for (const { alignments, delimiter, from, rows, to } of tables) {
    let previous = Math.max(0, from - 1);

    for (const [index, row] of rows.entries()) {
      const header = index === 0;

      hidden.push(lineClass(header).range(row.from));

      for (const [column, { content, slot }] of row.cells.entries()) {
        const start = column === 0 ? row.from : slot.from;

        const end =
          column < row.cells.length - 1
            ? slot.to + 1
            : header
              ? delimiter.to
              : row.to;

        if (start < end) {
          cells.push(
            Decoration.mark({
              attributes: {
                'data-column': String(column),
                role: header ? 'columnheader' : 'cell',
                style: `text-align: ${alignments[column] ?? 'start'}`,
              },
              class: 'cm-cell',
              inclusive: true,
            }).range(start, end)
          );
        }

        push(hidden, start, content.from);
        push(hidden, content.to, end);
        push(atoms, previous, content.from);

        for (const { index } of doc
          .sliceString(content.from, content.to)
          .matchAll(/\\\|/g)) {
          push(atoms, content.from + index, content.from + index + 2);
        }

        previous = content.to;
      }
    }

    push(atoms, previous, Math.min(to + 1, doc.length));
  }

  return {
    atoms: Decoration.set(atoms, true),
    cells: Decoration.set(cells, true),
    hidden: Decoration.set(hidden, true),
    sources: all.filter(isSource),
    tables,
    wrappers: BlockWrapper.set(
      tables.map(({ from, to }) => wrapper.range(from, to))
    ),
  };
}

const field = StateField.define<Layout>({
  create: layOut,
  provide: (field) => [
    EditorView.atomicRanges.of((view) => view.state.field(field).atoms),
    EditorView.blockWrappers.from(field, ({ wrappers }) => wrappers),
    EditorView.decorations.from(field, ({ hidden }) => hidden),
    EditorView.outerDecorations.from(field, ({ cells }) => cells),
  ],
  update(layout, { docChanged, selection, startState, state }) {
    const { sources, tables } = layout;

    return docChanged ||
      syntaxTree(startState) !== syntaxTree(state) ||
      (selection && tables.length + sources.length > 0)
      ? layOut(state)
      : layout;
  },
});

export function sourcesIn(state: EditorState): Table[] {
  return state.field(field, false)?.sources ?? [];
}

export function tablesIn(state: EditorState): Table[] {
  return state.field(field, false)?.tables ?? [];
}

export function placeAt(
  state: EditorState,
  position = state.selection.main.head
): Place | undefined {
  return findPlace(tablesIn(state), position);
}

export function snap(state: EditorState, position: number): number {
  const place = placeAt(state, position);

  return place ? clamp(position, place.cell.content) : position;
}

const theme = EditorView.baseTheme({
  '.cm-cell': {
    border: '1px solid var(--border)',
    display: 'table-cell',
    maxWidth: 'min(26em, 64vw)',
    minWidth: '4.5em',
    overflowWrap: 'break-word',
    padding: '4px 10px',
    verticalAlign: 'top',
    wordBreak: 'normal',
  },
  '.cm-table': { borderCollapse: 'collapse', display: 'table' },
  '.cm-table > .cm-line': { display: 'table-row' },
  '.cm-table-controls': {
    left: '0',
    position: 'absolute',
    top: '0',
    zIndex: '4',
  },
  '&:not(:focus-within) .cm-table-controls:not(:has([aria-expanded="true"]))': {
    visibility: 'hidden',
  },
  '.cm-table-header .cm-cell': { backgroundColor: 'var(--muted)' },
});

export const tableLayout: Extension = [field, theme];
