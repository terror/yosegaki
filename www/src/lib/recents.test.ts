import { Recents } from '@/lib/recents';
import { expect, test } from 'bun:test';

test('recents', () => {
  localStorage.setItem(
    'recents',
    JSON.stringify([
      { id: 'foo/bar', title: '' },
      { id: 'foo', title: 'foo' },
    ])
  );

  const recents = new Recents();

  expect(recents.getSnapshot().documents).toEqual([
    { editedAt: 0, id: 'foo', title: 'foo' },
  ]);

  recents.save({ editedAt: 2, id: 'bar', title: 'bar' });
  recents.save({ editedAt: 1, id: 'foo', title: 'baz' });

  const documents = [
    { editedAt: 2, id: 'bar', title: 'bar' },
    { editedAt: 1, id: 'foo', title: 'baz' },
  ];

  expect(recents.getSnapshot().documents).toEqual(documents);
  expect(new Recents().getSnapshot().documents).toEqual(documents);

  recents.remove('foo');

  expect(new Recents().getSnapshot().documents).toEqual([documents[0]]);

  localStorage.clear();

  window.dispatchEvent(new StorageEvent('storage', { key: 'recents' }));

  expect(recents.getSnapshot().documents).toEqual([]);
});
