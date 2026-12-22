import { describeDay, describePresence } from '@/lib/describe';
import { expect, test } from 'bun:test';

function presence(...names: string[]) {
  return describePresence(names.map((name) => ({ name })));
}

test('days', () => {
  const now = new Date(2026, 0, 10, 1).getTime();

  const day = (...date: [number, number, number, number]) =>
    describeDay(new Date(...date).getTime(), now);

  expect(day(2026, 0, 11, 0)).toBe('today');
  expect(day(2026, 0, 10, 0)).toBe('today');
  expect(day(2026, 0, 9, 23)).toBe('yesterday');
  expect(day(2026, 0, 4, 0)).toBe('6 days ago');
  expect(day(2026, 0, 3, 23)).toBe('3 Jan');
  expect(day(2025, 11, 31, 0)).toBe('31 Dec 2025');
});

test('presence', () => {
  expect(presence()).toBe('');
  expect(presence('foo')).toBe('foo is here');
  expect(presence('foo', 'bar')).toBe('foo and bar are here');
  expect(presence('foo', 'bar', 'baz')).toBe('foo, bar and baz are here');
  expect(presence('foo', 'bar', 'baz', 'bob')).toBe(
    'foo, bar and 2 others are here'
  );
});
