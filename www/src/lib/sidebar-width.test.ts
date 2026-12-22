import { sidebarWidth } from '@/lib/sidebar-width';
import { expect, test } from 'bun:test';

test.each([
  [null, 248],
  ['foo', 248],
  [Number.NaN, 248],
  [0, 200],
  [300.4, 300],
  [1000, 420],
])('sidebar width from %p is %p', (value, expected) => {
  expect(sidebarWidth(value)).toBe(expected);
});
