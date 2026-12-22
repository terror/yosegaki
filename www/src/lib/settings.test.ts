import { type Preferences, Settings } from '@/lib/settings';
import { readStorage } from '@/lib/storage';
import { expect, test } from 'bun:test';

function applied() {
  const { motion, textSize, typeface } = document.documentElement.dataset;

  return { motion, textSize, typeface };
}

test('settings', () => {
  const defaults: Preferences = {
    spelling: true,
    still: false,
    textSize: 'medium',
    typeface: 'sans',
    waves: true,
  };

  localStorage.setItem('settings', JSON.stringify({ textSize: 'foo' }));

  const settings = new Settings();

  expect(settings.getSnapshot()).toEqual(defaults);
  expect(applied()).toEqual({
    motion: 'system',
    textSize: 'medium',
    typeface: 'sans',
  });

  const changes: Preferences = {
    spelling: false,
    still: true,
    textSize: 'large',
    typeface: 'serif',
    waves: false,
  };

  settings.change(changes);

  expect(settings.getSnapshot()).toEqual(changes);
  expect(new Settings().getSnapshot()).toEqual(changes);
  expect(readStorage('settings')).toEqual(changes);
  expect(applied()).toEqual({
    motion: 'reduce',
    textSize: 'large',
    typeface: 'serif',
  });

  localStorage.clear();

  window.dispatchEvent(new StorageEvent('storage', { key: 'settings' }));

  expect(settings.getSnapshot()).toEqual(defaults);
});
