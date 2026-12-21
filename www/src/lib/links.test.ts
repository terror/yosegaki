import { linkAt } from '@/lib/links';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { expect, test } from 'bun:test';

test.each([
  ['[foo](https://foo.com)', 'https://foo.com'],
  ['<https://foo.com>', 'https://foo.com'],
  ['www.foo.com', 'https://www.foo.com'],
  ['[foo](javascript:foo)', undefined],
  ['foo', undefined],
])('%p', (doc, expected) => {
  const state = EditorState.create({
    doc,
    extensions: markdown({ base: markdownLanguage }),
  });

  expect(linkAt(state, 2)).toBe(expected);
});
