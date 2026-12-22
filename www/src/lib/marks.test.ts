import {
  draftMarks,
  type Mark,
  marks,
  proposedMarks,
  setMarks,
} from '@/lib/marks';
import { EditorView } from '@codemirror/view';
import { expect, test } from 'bun:test';

const author = { animal: 'otter', color: 'blue', name: 'foo' } as const;

const hunks = [
  { from: 0, insert: 'x', removed: '', to: 0 },
  { from: 4, insert: 'baz', removed: 'bar', to: 7 },
];

function render(doc: string, value: Mark[]) {
  const view = new EditorView({ doc, extensions: marks });

  view.dispatch({ effects: setMarks.of({ marks: value }) });

  const content = () =>
    view.contentDOM
      .querySelector('.cm-line')!
      .innerHTML.replaceAll(/<(\w+)[^>]*>/g, '<$1>')
      .replaceAll(/<(?:br|img)>/g, '');

  return { content, view };
}

test('suggestions show against the current text', () => {
  const { content, view } = render(
    'foo bar',
    proposedMarks(hunks, author, 'foo')
  );

  expect(content()).toBe('<ins>x</ins>foo <del>bar</del><ins>baz</ins>');

  view.dispatch({ changes: { from: 0, insert: 'bob ' } });

  expect(content()).toBe('bob <ins>x</ins>foo <del>bar</del><ins>baz</ins>');
});

test('drafts show against the draft text', () => {
  const { content } = render('xfoo baz', draftMarks(hunks, author));

  expect(content()).toBe('<ins>x</ins>foo <del>bar</del><ins>baz</ins>');
});

test('active comments are marked', () => {
  const { view } = render('foo', []);

  view.dispatch({
    effects: setMarks.of({
      active: 'bar',
      marks: [{ author, from: 0, id: 'bar', kind: 'comment', to: 3 }],
    }),
  });

  const mark = view.contentDOM.querySelector('.cm-mark-active')!;

  expect(mark.textContent).toBe('foo');
  expect(mark.getAttribute('data-mark')).toBe('bar');
});
