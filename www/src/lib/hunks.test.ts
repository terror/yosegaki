import { describeHunk, quote, toHunks } from '@/lib/hunks';
import { expect, test } from 'bun:test';

test('hunks', () => {
  expect(
    toHunks(
      [
        { retain: 4 },
        { delete: 3 },
        { insert: 'baz' },
        { retain: 1 },
        { insert: 'bob' },
      ],
      'foo bar foo'
    )
  ).toEqual([
    { from: 4, insert: 'baz', removed: 'bar', to: 7 },
    { from: 8, insert: 'bob', removed: '', to: 8 },
  ]);
});

test.each([
  ['foo', '', 'Add “foo”'],
  ['', 'foo', 'Delete “foo”'],
  ['foo', 'bar', 'Replace “bar” with “foo”'],
  ['\n', '', 'Change spacing'],
])('%p %p', (insert, removed, expected) => {
  expect(describeHunk({ from: 0, insert, removed, to: 0 })).toBe(expected);
});

test('quote', () => {
  expect(quote(' foo\n  bar ')).toBe('“foo bar”');
  expect(quote('😀'.repeat(61))).toBe(`“${'😀'.repeat(60)}…”`);
});
