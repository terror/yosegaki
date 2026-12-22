import { livePreview } from '@/lib/live-preview';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { forceParsing } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { expect, test } from 'bun:test';

const PARSE_TIMEOUT = 4000;

function open(doc: string, readOnly = false) {
  const view = new EditorView({
    doc,
    extensions: [
      EditorState.readOnly.of(readOnly),
      markdown({ base: markdownLanguage }),
      livePreview,
    ],
    parent: document.body,
  });

  forceParsing(view, doc.length, PARSE_TIMEOUT);

  return {
    lines: () =>
      [...view.contentDOM.querySelectorAll('.cm-line')].map(
        ({ textContent }) => textContent
      ),
    view,
  };
}

test.each([
  ['# foo', 'foo'],
  ['## foo ##', 'foo '],
  ['#', '#'],
  ['**foo** *bar* ~~baz~~', 'foo bar baz'],
  ['`foo`', 'foo'],
  ['\\*foo\\*', '*foo*'],
  ['[foo](https://foo.com "bar")', 'foo'],
  ['[foo]', '[foo]'],
  ['<https://foo.com>', 'https://foo.com'],
  ['> foo', 'foo'],
  ['- foo', '•foo'],
  ['1. foo', '1. foo'],
  ['- [ ] foo', 'foo'],
  ['---', ''],
])('%p hides syntax', (doc, expected) => {
  const { lines, view } = open(doc);

  expect(lines()).toEqual([expected]);

  view.destroy();
});

test('images on this server are shown', () => {
  const { lines, view } = open(
    '![foo](/images/bar)\n![foo](https://foo.com/images/bar)'
  );

  const sources = () =>
    [...view.contentDOM.querySelectorAll<HTMLImageElement>('.cm-image')].map(
      ({ alt, src }) => [alt, src]
    );

  expect(lines()).toEqual(['', '![foo](https://foo.com/images/bar)']);
  expect(sources()).toEqual([['foo', 'http://localhost/images/bar']]);

  Object.defineProperty(view, 'hasFocus', { value: true });

  view.dispatch({ selection: { anchor: 0 } });

  expect(lines()[0]).toBe('![foo](/images/bar)');
  expect(sources()).toEqual([['foo', 'http://localhost/images/bar']]);

  view.destroy();
});

test('code fences are collapsed', () => {
  const { lines, view } = open('```foo\nbar\n```');

  expect(lines()).toEqual(['foo', 'bar', '']);
  expect(view.contentDOM.querySelector('.cm-code-info')?.textContent).toBe(
    'foo'
  );
  expect(view.contentDOM.querySelectorAll('.cm-code-fence')).toHaveLength(1);

  view.destroy();
});

test('syntax stays hidden from people who cannot edit', () => {
  const { lines, view } = open('# foo', true);

  Object.defineProperty(view, 'hasFocus', { value: true });

  view.dispatch({ selection: { anchor: 0 } });

  expect(lines()).toEqual(['foo']);

  view.destroy();
});

test('syntax shows on the line being edited', () => {
  const { lines, view } = open('**foo**\n- **bar**\n\n# baz');

  Object.defineProperty(view, 'hasFocus', { value: true });

  view.dispatch({ selection: { anchor: 0 } });

  expect(lines()).toEqual(['**foo**', '•bar', '', 'baz']);

  view.dispatch({ selection: { anchor: 10 } });

  expect(lines()).toEqual(['foo', '•**bar**', '', 'baz']);

  view.dispatch({ selection: { anchor: 8 } });

  expect(lines()).toEqual(['foo', '- **bar**', '', 'baz']);

  view.destroy();
});

test('clicking a checkbox toggles the task', () => {
  const { view } = open('- foo\n  - [ ] bar');

  const checkbox = () => {
    forceParsing(view, view.state.doc.length, PARSE_TIMEOUT);

    return view.contentDOM.querySelector<HTMLInputElement>('.cm-checkbox')!;
  };

  const click = () => {
    checkbox().click();
  };

  click();

  expect(view.state.doc.toString()).toBe('- foo\n  - [x] bar');
  expect(checkbox().checked).toBe(true);

  click();

  expect(view.state.doc.toString()).toBe('- foo\n  - [ ] bar');
  expect(checkbox().checked).toBe(false);

  view.destroy();
});
