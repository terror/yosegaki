import { linkAt } from '@/lib/links';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { forceParsing } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { expect, test } from 'bun:test';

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
