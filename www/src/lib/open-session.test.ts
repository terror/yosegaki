import { loadModules } from '@/lib/open-session';
import { expect, mock, test } from 'bun:test';

test('the runtime starts once', async () => {
  const init = mock(async () => Promise.resolve());

  init.mockImplementationOnce(async () => Promise.reject(new Error('foo')));

  await mock.module('loro-crdt/web/loro_wasm.js', () => ({ default: init }));

  const failures = await Promise.allSettled([loadModules(), loadModules()]);

  expect(failures.map(({ status }) => status)).toEqual([
    'rejected',
    'rejected',
  ]);
  expect(init).toHaveBeenCalledTimes(1);

  await Promise.all([loadModules(), loadModules()]);
  await loadModules();

  expect(init).toHaveBeenCalledTimes(2);
});
