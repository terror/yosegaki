import {
  type Alignment,
  blankRow,
  type Cell,
  clamp,
  escapeBars,
  isWithin,
  type Place,
  readRow,
  type Row,
  type Span,
  type Table,
} from '@/lib/table';
import { placeAt, snap, sourcesIn, tablesIn } from '@/lib/table-layout';
import { syntaxTree } from '@codemirror/language';
import {
  type ChangeSpec,
  EditorSelection,
  EditorState,
  type Extension,
  Prec,
  type SelectionRange,
  type Text,
  Transaction,
  type TransactionSpec,
} from '@codemirror/state';
import { type Command, type EditorView, keymap } from '@codemirror/view';

const EDITS = ['delete', 'input', 'move'];

const LINE_EDITS = [
  'delete.dedent',
  'input.copyline',
  'input.indent',
  'move.line',
];

const NEW_COLUMNS = 3;

const NEW_ROWS = 2;

const RULES = { center: ':-:', left: ':--', none: '---', right: '--:' };

type Edit = Span & { insert: string };

export type Side = 'after' | 'before';

function delimiterRow(columns: number): string {
  return `|${` ${RULES.none} |`.repeat(columns)}`;
}

function isBlank(doc: Text, position: number): boolean {
  return (
    position < 0 ||
    position > doc.length ||
    doc.lineAt(position).text.trim() === ''
  );
}

function toCellText(
  doc: Text,
  text: string,
  { from }: Pick<Span, 'from'>
): string {
  const line = doc.lineAt(from);

  const slashes = /\\*$/.exec(line.text.slice(0, from - line.from))![0].length;

  const flat = text.replaceAll(/\s*\n\s*/g, ' ');

  return slashes % 2 === 1 && flat.startsWith('|')
    ? `|${escapeBars(flat.slice(1))}`
    : escapeBars(flat);
}

function restoreBreak(state: EditorState, edit: Edit): Edit {
  const { from, insert, to } = edit;

  const { doc, selection } = state;

  const clipped =
    selection.main.to < to &&
    tablesIn(state).some((table) => from > table.from && to === table.to + 1);

  if (!clipped) {
    return edit;
  }

  const before = doc.sliceString(from, to);

  const after = `${insert}\n`;

  const limit = Math.min(before.length, after.length);

  const differing = Array.from({ length: limit }).findIndex(
    (_, index) => before.at(-1 - index) !== after.at(-1 - index)
  );

  const shared = differing === -1 ? limit : differing;

  return {
    from,
    insert: after.slice(0, after.length - shared),
    to: to - shared,
  };
}

function fit(transaction: Transaction, edit: Edit): Edit[] {
  const { startState } = transaction;

  const { from, insert, to } = edit;

  const { doc, selection } = startState;

  const touched = tablesIn(startState).filter(
    (table) =>
      from <= table.to &&
      to >= table.from &&
      !(from <= table.from && to >= table.to)
  );

  if (touched.length === 0) {
    return [edit];
  }

  const own =
    selection.main.empty && transaction.isUserEvent('delete')
      ? placeAt(startState)?.cell
      : undefined;

  const edits: Edit[] = [];

  const push = (start: number, end: number, inside: boolean) => {
    const text = edits.length === 0 ? insert : '';

    if (start < end || (inside && start === end)) {
      edits.push({
        from: start,
        insert: inside ? toCellText(doc, text, { from: start }) : text,
        to: end,
      });
    }
  };

  let position = from;

  for (const table of touched) {
    push(position, Math.min(to, table.from - 1), false);

    for (const { content } of table.rows.flatMap(({ cells }) => cells)) {
      if (!own || own.content.from === content.from) {
        push(Math.max(from, content.from), Math.min(to, content.to), true);
      }
    }

    position = table.to + 1;
  }

  push(Math.max(from, position), to, false);

  if (edits.length === 0 && insert) {
    const target = snap(startState, from);

    push(target, target, true);
  }

  return edits.filter(({ from, insert, to }) => from < to || insert);
}

function separate(startState: EditorState, changes: ChangeSpec[]) {
  const { doc } = startState;

  const set = startState.changes(changes);

  const next = set.apply(doc);

  return tablesIn(startState)
    .filter(({ to }) => isBlank(doc, to + 1) && !set.touchesRange(to))
    .map(({ to }) => set.mapPos(to) + 1)
    .filter((position) => !isBlank(next, position))
    .map((position) => ({ from: position, insert: '\n' }));
}

function keepShape(
  transaction: Transaction
): TransactionSpec | readonly TransactionSpec[] {
  const { changes, docChanged, effects, newSelection, selection, startState } =
    transaction;

  const tables = tablesIn(startState);

  if (tables.length === 0) {
    return transaction;
  }

  if (!docChanged) {
    const { empty, head } = newSelection.main;

    const target = snap(startState, head);

    return selection && empty && target !== head
      ? [transaction, { selection: { anchor: target } }]
      : transaction;
  }

  if (!EDITS.some((event) => transaction.isUserEvent(event))) {
    return transaction;
  }

  const originals: Edit[] = [];

  changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    originals.push({ from, insert: inserted.toString(), to });
  });

  const isInside = ({ from, to }: Span) =>
    tables.some((table) => from <= table.to && to >= table.from);

  if (
    LINE_EDITS.some((event) => transaction.isUserEvent(event)) &&
    originals.some(isInside)
  ) {
    return [];
  }

  const edits = originals.map((edit) =>
    fit(transaction, restoreBreak(startState, edit))
  );

  const fitted = edits.flat();

  const breaks = separate(startState, fitted).map((change) => ({
    changes: change,
    sequential: true,
  }));

  const unchanged = edits.every(
    (fitted, index) =>
      fitted.length === 1 &&
      fitted[0].from === originals[index].from &&
      fitted[0].insert === originals[index].insert &&
      fitted[0].to === originals[index].to
  );

  if (unchanged) {
    return breaks.length > 0 ? [transaction, ...breaks] : transaction;
  }

  const first = fitted.at(0);

  const { head } = startState.selection.main;

  const anchor = first
    ? startState.changes(fitted).mapPos(first.from, -1) + first.insert.length
    : placeAt(startState, head)
      ? head
      : snap(startState, originals[0].from);

  return [
    {
      changes: fitted,
      effects,
      scrollIntoView: true,
      selection: { anchor },
      userEvent: transaction.annotation(Transaction.userEvent),
    },
    ...breaks,
  ];
}

function dispatch(
  view: EditorView,
  changes: ChangeSpec,
  anchor: number,
  {
    insert = '',
    offset = 0,
    side = insert ? -1 : 1,
  }: { insert?: string; offset?: number; side?: number } = {}
): true {
  const { state } = view;

  view.dispatch({
    changes,
    filter: false,
    scrollIntoView: true,
    selection: {
      anchor:
        state.changes(changes).mapPos(anchor, side) + (insert ? offset : 0),
    },
    userEvent: 'input',
  });

  return true;
}

function select(view: EditorView, range: SelectionRange | number): true {
  view.dispatch({
    scrollIntoView: true,
    selection:
      typeof range === 'number'
        ? { anchor: range }
        : EditorSelection.create([range]),
    userEvent: 'select',
  });

  return true;
}

function blankOffset(column: number): number {
  return 2 + column * 3;
}

function tidy(view: EditorView): Place | undefined {
  const place = placeAt(view.state);

  if (!place || view.state.readOnly) {
    return undefined;
  }

  const rows = allRows(place.table);

  const columns = Math.max(...rows.map(({ cells }) => cells.length));

  const changes = rows.flatMap(
    ({ cells, closed, from, opened, to }, index): ChangeSpec[] => {
      const missing = (index === 0 ? ` ${RULES.none} |` : '  |').repeat(
        columns - cells.length
      );

      const end = (closed ? '' : ' |') + missing;

      return [
        ...(opened ? [] : [{ from, insert: '| ' }]),
        ...(end ? [{ from: to, insert: end }] : []),
      ];
    }
  );

  if (changes.length > 0) {
    const { head } = view.state.selection.main;

    dispatch(view, changes, head, {
      side: rows.some(({ to }) => to === head) ? -1 : 1,
    });
  }

  return placeAt(view.state);
}

function tableCommand(
  run: (view: EditorView, place: Place) => boolean
): Command {
  return (view) => {
    const place = tidy(view);

    return place ? run(view, place) : false;
  };
}

function allRows({ delimiter, rows }: Table): Row[] {
  return [delimiter, ...rows];
}

function columnCells(table: Table, column: number): Cell[] {
  return allRows(table).flatMap(({ cells }) => cells.slice(column, column + 1));
}

export function addRow(side: Side, start = false): Command {
  return tableCommand((view, { column, row, table }) => {
    const text = blankRow(table.delimiter.cells.length);

    const above = side === 'before' && row > 0;

    const { from, to } = row === 0 ? table.delimiter : table.rows[row];

    const insert = above ? `${text}\n` : `\n${text}`;

    const position = above ? from : to;

    return dispatch(view, { from: position, insert }, position, {
      insert,
      offset: blankOffset(start ? 0 : column) + (above ? 0 : 1),
    });
  });
}

export function addColumn(side: Side): Command {
  return tableCommand((view, { cell, column, table }) => {
    const changes = allRows(table).flatMap((row) => {
      const cell = row.cells.at(column);

      const text = row === table.delimiter ? ` ${RULES.none} ` : '  ';

      return cell
        ? side === 'before'
          ? [{ from: cell.slot.from, insert: `${text}|` }]
          : [{ from: cell.slot.to, insert: `|${text}` }]
        : [];
    });

    return side === 'before'
      ? dispatch(view, changes, cell.slot.from, { insert: '  |', offset: 1 })
      : dispatch(view, changes, cell.slot.to, { insert: '|  ', offset: 2 });
  });
}

export const deleteTable: Command = tableCommand((view, { table }) =>
  dispatch(view, { from: table.from, to: table.to }, table.from)
);

export const deleteRow: Command = tableCommand(
  (view, { column, row, table }) => {
    if (row === 0) {
      return false;
    }

    const { from, to } = table.rows[row];

    const target = table.rows[row + 1] ?? table.rows[row - 1];

    const cell = target.cells[Math.min(column, target.cells.length - 1)];

    return dispatch(view, { from: from - 1, to }, cell.content.to);
  }
);

export const deleteColumn: Command = tableCommand(
  (view, { column, row, table }) => {
    const { cells } = table.rows[row];

    if (table.delimiter.cells.length === 1) {
      return deleteTable(view);
    }

    return dispatch(
      view,
      columnCells(table, column).map(({ slot: { from, to } }) => ({
        from,
        to: to + 1,
      })),
      (cells[column + 1] ?? cells[column - 1]).content.to
    );
  }
);

export function moveRow(side: Side): Command {
  return tableCommand((view, { row, table }) => {
    const { doc, selection } = view.state;

    const neighbor = side === 'after' ? row + 1 : row - 1;

    if (row === 0 || neighbor === 0 || neighbor >= table.rows.length) {
      return true;
    }

    const { from, to } = table.rows[row];

    const other = table.rows[neighbor];

    const text = doc.sliceString(other.from, other.to);

    return dispatch(
      view,
      side === 'after'
        ? [
            { from, insert: `${text}\n` },
            { from: to, to: other.to },
          ]
        : [
            { from: other.from, to: from },
            { from: to, insert: `\n${text}` },
          ],
      selection.main.head
    );
  });
}

export function moveColumn(side: Side): Command {
  return tableCommand((view, { column, table }) => {
    const { doc, selection } = view.state;

    const neighbor = side === 'after' ? column + 1 : column - 1;

    if (neighbor < 0 || neighbor >= table.delimiter.cells.length) {
      return true;
    }

    const others = columnCells(table, neighbor);

    const changes = columnCells(table, column).flatMap(({ slot }, index) => {
      const { from, to } = others[index].slot;

      return [
        { from, to: to + 1 },
        {
          from: side === 'after' ? slot.from : slot.to + 1,
          insert: `${doc.sliceString(from, to)}|`,
        },
      ];
    });

    return dispatch(view, changes, selection.main.head);
  });
}

export function alignColumn(alignment: Alignment | undefined): Command {
  return tableCommand((view, { column, table }) =>
    dispatch(
      view,
      {
        ...table.delimiter.cells[column].slot,
        insert: ` ${RULES[alignment ?? 'none']} `,
      },
      view.state.selection.main.head
    )
  );
}

export const insertTable: Command = (view) => {
  const { state } = view;

  if (state.readOnly || placeAt(state)) {
    return false;
  }

  const { doc, selection } = state;

  const line = doc.lineAt(selection.main.head);

  const empty = isBlank(doc, line.from);

  const start = empty ? (isBlank(doc, line.from - 1) ? '' : '\n') : '\n\n';

  const end = isBlank(doc, line.to + 1) ? '' : '\n';

  const table = [
    blankRow(NEW_COLUMNS),
    delimiterRow(NEW_COLUMNS),
    ...Array.from({ length: NEW_ROWS }, () => blankRow(NEW_COLUMNS)),
  ].join('\n');

  const from = empty ? line.from : line.to;

  const insert = start + table + end;

  return dispatch(view, { from, insert, to: line.to }, from, {
    insert,
    offset: start.length + blankOffset(0),
  });
};

const finishTable: Command = (view) => {
  const { state } = view;

  const { doc, selection } = state;

  const { empty, head } = selection.main;

  const line = doc.lineAt(head);

  if (!empty || state.readOnly || head !== line.to) {
    return false;
  }

  const source = sourcesIn(state).at(0);

  if (source?.rows[1]) {
    return select(view, source.rows[1].cells[0].content.to);
  }

  const { cells, closed, opened } = readRow(line);

  const paragraph = syntaxTree(state).resolveInner(line.from, 1);

  if (
    !source &&
    (!closed ||
      !opened ||
      paragraph.name !== 'Paragraph' ||
      paragraph.parent?.name !== 'Document' ||
      paragraph.from !== line.from ||
      paragraph.to !== line.to)
  ) {
    return false;
  }

  const insert = [
    '',
    ...(source ? [] : [delimiterRow(cells.length)]),
    blankRow(cells.length),
  ].join('\n');

  return dispatch(view, { from: head, insert }, head, {
    insert,
    offset: insert.lastIndexOf('\n') + 1 + blankOffset(0),
  });
};

function leave(view: EditorView, table: Span, forward: boolean): true {
  const { doc } = view.state;

  const outside = forward ? table.to + 1 : table.from - 1;

  if (outside >= 0 && outside <= doc.length && isBlank(doc, outside)) {
    return select(view, outside);
  }

  const position = forward ? table.to : table.from;

  return dispatch(view, { from: position, insert: '\n' }, position, {
    insert: '\n',
    offset: forward ? 1 : 0,
  });
}

const enter: Command = (view) => {
  const place = tidy(view);

  if (!place) {
    return finishTable(view);
  }

  const { column, row, table } = place;

  const { doc } = view.state;

  const below = table.rows.at(row + 1);

  if (below) {
    const { content } = below.cells[Math.min(column, below.cells.length - 1)];

    return select(view, content.to);
  }

  const { cells, from, to } = table.rows[row];

  const empty = cells.every(({ slot }) => isBlankSpan(doc, slot));

  if (row < 2 || !empty) {
    return addRow('after')(view);
  }

  view.dispatch({
    changes: { from: from - 1, to },
    filter: false,
    userEvent: 'delete',
  });

  return leave(view, { from: table.from, to: from - 1 }, true);
};

function isBlankSpan(doc: Text, { from, to }: Span): boolean {
  return doc.sliceString(from, to).trim() === '';
}

function step(forward: boolean): Command {
  return (view) => {
    const place = placeAt(view.state);

    if (!place) {
      return false;
    }

    const cells = place.table.rows.flatMap(({ cells }) => cells);

    const next = cells.at(cells.indexOf(place.cell) + (forward ? 1 : -1));

    if (forward && !next) {
      return addRow('after', true)(view);
    }

    return cells[0] === place.cell && !forward
      ? true
      : select(view, next!.content.to);
  };
}

function visualRow(view: EditorView, position: number): number | undefined {
  return view.coordsAtPos(position)?.top;
}

function positionNear(
  view: EditorView,
  position: number,
  x: number | undefined
): number {
  const rect = view.coordsAtPos(position);

  return rect && x !== undefined
    ? view.posAtCoords({ x, y: (rect.top + rect.bottom) / 2 }, false)
    : position;
}

function moveVertically(forward: boolean): Command {
  return (view) => {
    const { doc, selection } = view.state;

    const { main } = selection;

    const place = placeAt(view.state);

    if (!place || !main.empty) {
      return false;
    }

    const { cell, column, row, table } = place;

    const next = view.moveVertically(main, forward);

    if (
      isWithin(next.head, cell.content) &&
      visualRow(view, next.head) !== visualRow(view, main.head)
    ) {
      return select(view, next);
    }

    const x = view.coordsAtPos(main.head)?.left;

    const target = table.rows.at(forward ? row + 1 : row - 1);

    if (target && (forward || row > 0)) {
      const { content } =
        target.cells[Math.min(column, target.cells.length - 1)];

      return select(
        view,
        clamp(
          positionNear(view, forward ? content.from : content.to, x),
          content
        )
      );
    }

    const outside = forward ? table.to + 1 : table.from - 1;

    return outside < 0 || outside > doc.length
      ? leave(view, table, forward)
      : select(view, positionNear(view, outside, x));
  };
}

function moveToEdge(edge: 'from' | 'to', extend = false): Command {
  return (view) => {
    const place = placeAt(view.state);

    if (!place) {
      return false;
    }

    const { anchor } = view.state.selection.main;

    const head = place.cell.content[edge];

    return select(view, extend ? EditorSelection.range(anchor, head) : head);
  };
}

const toStart = { run: moveToEdge('from'), shift: moveToEdge('from', true) };

const toEnd = { run: moveToEdge('to'), shift: moveToEdge('to', true) };

export const tableEditing: Extension = [
  EditorState.transactionFilter.of(keepShape),
  Prec.high(
    keymap.of([
      { key: 'Alt-ArrowDown', run: moveRow('after') },
      { key: 'Alt-ArrowUp', run: moveRow('before') },
      { key: 'ArrowDown', run: moveVertically(true) },
      { key: 'ArrowUp', run: moveVertically(false) },
      { key: 'End', ...toEnd },
      { key: 'Enter', run: enter },
      { key: 'Home', ...toStart },
      { key: 'Mod-Enter', run: addRow('after') },
      { key: 'Tab', run: step(true), shift: step(false) },
      { mac: 'Cmd-ArrowLeft', ...toStart },
      { mac: 'Cmd-ArrowRight', ...toEnd },
      { mac: 'Ctrl-a', ...toStart },
      { mac: 'Ctrl-e', ...toEnd },
    ])
  ),
];
