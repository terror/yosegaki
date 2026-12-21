import { chosenTheme, currentTheme, setTheme } from '@/lib/theme';
import { expect, test } from 'bun:test';

test('theme', () => {
  const system = currentTheme();

  setTheme('dark');

  expect(chosenTheme()).toBe('dark');
  expect(currentTheme()).toBe('dark');
  expect(localStorage.getItem('theme')).toBe('dark');

  setTheme(undefined);

  expect(chosenTheme()).toBeUndefined();
  expect(currentTheme()).toBe(system);
  expect(localStorage.getItem('theme')).toBeNull();
});
