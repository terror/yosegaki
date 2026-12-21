import { loadRecents, saveRecent } from '@/lib/recents';
import { expect, test } from 'bun:test';

test('recents', () => {
  localStorage.setItem(
    'recents',
    JSON.stringify([{ id: 'foo/bar', title: '' }])
  );

  expect(loadRecents()).toEqual([]);

  saveRecent({ id: 'foo', title: 'foo' });
  saveRecent({ id: 'bar', title: 'bar' });
  saveRecent({ id: 'foo', title: 'baz' });

  expect(loadRecents()).toEqual([
    { id: 'foo', title: 'baz' },
    { id: 'bar', title: 'bar' },
  ]);
});
