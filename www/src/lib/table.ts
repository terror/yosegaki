import { syntaxTree } from '@codemirror/language';
import type { EditorState, Line, Text } from '@codemirror/state';

const BLANK_CELL = '  |';

const ESCAPED_OR_BAR = /\\.|\|/g;

export type Alignment = 'center' | 'left' | 'right';

export type Span = {
  from: number;
  to: number;
};

export type Cell = {
  content: Span;
  slot: Span;
};

export type Row = Span & {
  cells: Cell[];
  closed: boolean;
  opened: boolean;
};

export type Table = Span & {
  alignments: (Alignment | undefined)[];
  delimiter: Row;
  rows: Row[];
};

export type Place = {
  cell: Cell;
  column: number;
  row: number;
  table: Table;
};

export function blankRow(columns: number): string {
  return `|${BLANK_CELL.repeat(columns)}`;
}

export function escapeBars(text: string): string {
  return text.replaceAll(ESCAPED_OR_BAR, (match) =>
    match === '|' ? String.raw`\|` : match
  );
}

export function isWithin(position: number, { from, to }: Span): boolean {
  return position >= from && position <= to;
}

function readContent(text: string, offset: number, head: number): Span {
  const blank = text.trim() === '';

  if (blank && isWithin(head, { from: offset, to: offset + text.length })) {
    return { from: head, to: head };
  }

  const from =
    offset +
    (blank ? Math.min(1, text.length) : text.length - text.trimStart().length);

  const end = blank ? from : offset + text.trimEnd().length;

  return {
    from,
    to: isWithin(head, { from: end, to: offset + text.length }) ? head : end,
  };
}

export function readRow({ from, text, to }: Line, head = -1): Row {
  const bars = [...text.matchAll(ESCAPED_OR_BAR)]
    .filter(([match]) => match === '|')
    .map(({ index }) => index);

  const opened = bars.length > 0 && text.slice(0, bars[0]).trim() === '';

  const closed =
    bars.length > (opened ? 1 : 0) &&
    text.slice(bars.at(-1)! + 1).trim() === '';

  const edges = [
    ...(opened ? [] : [-1]),
    ...bars,
    ...(closed ? [] : [text.length]),
  ];

  const cells = edges.slice(1).map((end, index) => {
    const start = edges[index] + 1;

    return {
      content: readContent(text.slice(start, end), from + start, head),
      slot: { from: from + start, to: from + end },
    };
  });

  return { cells, closed, from, opened, to };
}

function readAlignment(doc: Text, { content }: Cell): Alignment | undefined {
  const text = doc.sliceString(content.from, content.to);

  if (text.startsWith(':')) {
    return text.endsWith(':') ? 'center' : 'left';
  }

  return text.endsWith(':') ? 'right' : undefined;
}

export function readTables(state: EditorState): Table[] {
  const { doc, readOnly, selection } = state;

  const head = readOnly ? -1 : selection.main.head;

  const tables: Table[] = [];

  const cursor = syntaxTree(state).cursor();

  for (let more = cursor.firstChild(); more; more = cursor.nextSibling()) {
    if (cursor.name === 'Table') {
      const first = doc.lineAt(cursor.from).number;
      const last = doc.lineAt(cursor.to).number;

      const [header, delimiter, ...body] = Array.from(
        { length: last - first + 1 },
        (_, index) => readRow(doc.line(first + index), head)
      );

      tables.push({
        alignments: delimiter.cells.map((cell) => readAlignment(doc, cell)),
        delimiter,
        from: header.from,
        rows: [header, ...body],
        to: doc.line(last).to,
      });
    }
  }

  return tables;
}

export function findPlace(
  tables: Table[],
  position: number
): Place | undefined {
  const table = tables.find((table) => isWithin(position, table));

  if (!table) {
    return undefined;
  }

  const distance = ({ content: { from, to } }: Cell) =>
    Math.max(from - position, position - to, 0);

  const places = table.rows.flatMap(({ cells }, row) =>
    cells.map((cell, column) => ({ cell, column, row, table }))
  );

  return places.reduce((nearest, place) =>
    distance(place.cell) < distance(nearest.cell) ? place : nearest
  );
}

export function clamp(position: number, { from, to }: Span): number {
  return Math.min(Math.max(position, from), to);
}
