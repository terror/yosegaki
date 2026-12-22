import { linkAt, links } from '@/lib/links';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { forceParsing } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { expect, spyOn, test } from 'bun:test';

test.each([
  ['[foo](https://foo.com)', 'https://foo.com'],
  ['<https://foo.com>', 'https://foo.com'],
  ['www.foo.com', 'https://www.foo.com'],
  ['[foo](javascript:foo)', undefined],
  ['foo', undefined],
])('%p', (doc, expected) => {
  const view = new EditorView({
    doc,
    extensions: markdown({ base: markdownLanguage }),
  });

  forceParsing(view, doc.length, 4000);

  expect(linkAt(view.state, 2)).toBe(expected);
});

test('links can be opened from the cursor', () => {
  const doc = 'foo https://foo.com';

  const view = new EditorView({
    doc,
    extensions: [links, markdown({ base: markdownLanguage })],
    parent: document.body,
  });

  forceParsing(view, doc.length, 4000);

  const button = () => view.dom.querySelector('button');

  view.dispatch({ selection: { anchor: 6 } });

  expect(button()?.textContent).toBe('Open link');

  const open = spyOn(window, 'open').mockReturnValue(null);

  button()?.click();

  expect(open).toHaveBeenCalledWith(
    'https://foo.com',
    '_blank',
    'noopener,noreferrer'
  );

  open.mockRestore();

  view.dispatch({ selection: { anchor: 0 } });

  expect(button()).toBeNull();

  view.destroy();
});
