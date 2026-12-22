import {
  addColumn,
  addRow,
  alignColumn,
  deleteColumn,
  deleteRow,
  deleteTable,
  insertTable,
  moveColumn,
  moveRow,
  tableEditing,
} from '@/lib/table-editing';
import { tableLayout } from '@/lib/table-layout';
import { defaultKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import {
  type Command,
  EditorView,
  keymap,
  runScopeHandlers,
} from '@codemirror/view';
import { expect, test } from 'bun:test';

const TABLE = '| a | b |\n| --- | --- |\n| c | d |';

function open(marked: string) {
  const [before, selected, after] = marked.includes('[')
    ? marked.split(/[[\]]/)
    : [marked.split('^')[0], '', marked.split('^')[1]];

  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({
      doc: before + selected + after,
      extensions: [
        keymap.of(defaultKeymap),
        markdown({ base: markdownLanguage }),
        tableLayout,
        tableEditing,
      ],
      selection: {
        anchor: before.length,
        head: before.length + selected.length,
      },
    }),
  });

  return {
    show: () => {
      const { doc, selection } = view.state;

      const { head } = selection.main;

      return `${doc.sliceString(0, head)}^${doc.sliceString(head)}`;
    },
    view,
  };
}

function edit(marked: string, spec: (view: EditorView) => TransactionSpec) {
  const { show, view } = open(marked);

  view.dispatch(spec(view));

  const result = show();

  view.destroy();

  return result;
}

function type(marked: string, text: string) {
  return edit(marked, ({ state }) => ({
    ...state.replaceSelection(text),
    userEvent: 'input.type',
  }));
}

function press(marked: string, key: string, shiftKey = false) {
  const { show, view } = open(marked);

  runScopeHandlers(
    view,
    new KeyboardEvent('keydown', { key, shiftKey }),
    'editor'
  );

  const result = show();

  view.destroy();

  return result;
}

test('rows and cells are laid out without their syntax', () => {
  const { view } = open(`^\n${TABLE}\n|  | \\| |`);

  const cells = [...view.contentDOM.querySelectorAll('.cm-table .cm-line')].map(
    (line) =>
      [...line.querySelectorAll('.cm-cell')].map(
        ({ textContent }) => textContent
      )
  );

  expect(cells).toEqual([
    ['a', 'b'],
    ['c', 'd'],
    ['', '\\|'],
  ]);

  view.dispatch({ selection: { anchor: 14 } });

  expect(view.state.selection.main.head).toBe(8);

  view.destroy();
});

test.each([
  ['| a^ | b |', 'x', '| ax^ | b |'],
  ['| a^ | b |', ' ', '| a ^ | b |'],
  ['| a^ | b |', '|', '| a\\|^ | b |'],
  ['| a\\^ | b |', '|', '| a\\|^ | b |'],
  ['| a^ | b |', 'x\ny', '| ax y^ | b |'],
  ['| [a | b] |', 'x', '| x^ |  |'],
])('typing in %p', (header, text, expected) => {
  const rest = '\n| --- | --- |\n| c | d |';

  expect(type(header + rest, text)).toBe(expected + rest);
});

test.each([
  [`${TABLE}\n^`, 'x', `${TABLE}\n\nx^`],
  [
    `f[oo\n\n| a${TABLE.slice(3)}`.replace('| a |', '| a] |'),
    '',
    `f^\n| ${TABLE.slice(3)}`,
  ],
  [`[foo\n${TABLE}\nbar]`, '', '^'],
])('typing around %p', (marked, text, expected) => {
  expect(type(marked, text)).toBe(expected);
});

test.each([
  [
    'Backspace',
    `${TABLE.slice(0, 6)}^${TABLE.slice(6)}`,
    `${TABLE.slice(0, 6)}^${TABLE.slice(6)}`,
  ],
  ['Backspace', `${TABLE}\n^`, `${TABLE.slice(0, -2)}^ |\n`],
  ['Tab', `| ^a${TABLE.slice(3)}`, `| a | b^${TABLE.slice(7)}`],
  ['Tab', `${TABLE.slice(0, -2)}^ |`, `${TABLE}\n| ^ |  |`],
  ['Enter', `| a^${TABLE.slice(3)}`, `${TABLE.slice(0, -6)}^ | d |`],
  ['Enter', `${TABLE.slice(0, -2)}^ |`, `${TABLE}\n|  | ^ |`],
  ['Enter', `${TABLE}\n| ^ |  |`, `${TABLE}\n^`],
  ['Enter', '| a | b |^', '| a | b |\n| --- | --- |\n| ^ |  |'],
  ['Enter', '| a | b |\n| - | - |^', '| a | b |\n| - | - |\n| ^ |  |'],
  ['Home', `| a^${TABLE.slice(3)}`, `| ^a${TABLE.slice(3)}`],
  ['End', `| ^a${TABLE.slice(3)}`, `| a^${TABLE.slice(3)}`],
])('%s in %p', (key, marked, expected) => {
  expect(press(marked, key)).toBe(expected);
});

test.each([
  [
    `${TABLE.slice(0, -2)}^ |\n\nfoo`,
    'dx |',
    `${TABLE.slice(0, -2)}x^ |\n\nfoo`,
  ],
  [`${TABLE.slice(0, -2)}^ |\n\nfoo`, ' |', `${TABLE.slice(0, -3)}^ |\n\nfoo`],
])(
  'typing in the last row of %p without its line break',
  (marked, insert, expected) => {
    expect(
      edit(marked, () => ({
        changes: { from: TABLE.length - 3, insert, to: TABLE.length + 1 },
        userEvent: 'input.type',
      }))
    ).toBe(expected);
  }
);

test('tabbing back', () => {
  expect(press(`| a | ^b${TABLE.slice(7)}`, 'Tab', true)).toBe(
    `| a^${TABLE.slice(3)}`
  );
});

test.each<[string, Command, string, string]>([
  [
    'add row before',
    addRow('before'),
    '| a |\n| - |\n| b^ |',
    '| a |\n| - |\n| ^ |\n| b |',
  ],
  [
    'add row after',
    addRow('after'),
    '| a^ |\n| - |\n| b |',
    '| a |\n| - |\n| ^ |\n| b |',
  ],
  [
    'delete row',
    deleteRow,
    '| a |\n| - |\n| b^ |\n| c |',
    '| a |\n| - |\n| c^ |',
  ],
  [
    'move row down',
    moveRow('after'),
    '| a |\n| - |\n| b^ |\n| c |',
    '| a |\n| - |\n| c |\n| b^ |',
  ],
  [
    'move row up',
    moveRow('before'),
    '| a |\n| - |\n| b |\n| c^ |',
    '| a |\n| - |\n| c^ |\n| b |',
  ],
  [
    'add column before',
    addColumn('before'),
    '| a^ |\n| - |',
    '| ^ | a |\n| --- | - |',
  ],
  [
    'add column after',
    addColumn('after'),
    'a^ | b\n--- | ---',
    '| a | ^ | b |\n| --- | --- | --- |',
  ],
  ['delete column', deleteColumn, '| a^ | b |\n| - | - |', '| b^ |\n| - |'],
  ['delete last column', deleteColumn, '| a^ |\n| - |\n\nfoo', '^\n\nfoo'],
  [
    'move column right',
    moveColumn('after'),
    '| a^ | b |\n| :- | - |',
    '| b | a^ |\n| - | :- |',
  ],
  [
    'move column left',
    moveColumn('before'),
    '| a | b^ |\n| - | -: |',
    '| b^ | a |\n| -: | - |',
  ],
  ['align column', alignColumn('center'), '| a^ |\n| - |', '| a^ |\n| :-: |'],
  ['delete table', deleteTable, 'foo\n\n| a^ |\n| - |', 'foo\n\n^'],
  [
    'insert table',
    insertTable,
    'foo^\nbar',
    'foo\n\n| ^ |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\nbar',
  ],
])('%s', (_name, command, marked, expected) => {
  const { show, view } = open(marked);

  command(view);

  expect(show()).toBe(expected);

  view.destroy();
});

test.each([
  ['Tab', '| ^ |  |'],
  ['Enter', '|  | ^ |'],
])('%s widens a ragged table', (key, row) => {
  expect(press('| a |\n| --- |\n| b | c^ |', key)).toBe(
    `| a |  |\n| --- | --- |\n| b | c |\n${row}`
  );
});
