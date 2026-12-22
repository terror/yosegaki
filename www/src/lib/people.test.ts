import { parsePeople } from '@/lib/people';
import { expect, test } from 'bun:test';

test('people', () => {
  const foo = { animal: 'otter', color: 'blue', name: 'foo' } as const;
  const bar = { animal: 'otter', color: 'green', name: 'bar' } as const;

  expect(parsePeople(null, foo)).toEqual({});

  expect(
    parsePeople({ bar: 0, foo: [foo, bar, { color: 'foo', name: '' }] }, foo)
  ).toEqual({ bar: [], foo: [bar] });
});
