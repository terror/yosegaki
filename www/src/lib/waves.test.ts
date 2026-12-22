import { parseWave, Waves } from '@/lib/waves';
import { expect, test } from 'bun:test';

test.each([
  [
    { id: 'foo', to: 'bar' },
    { id: 'foo', to: 'bar' },
  ],
  [{ id: 'foo' }, undefined],
  [null, undefined],
  ['foo', undefined],
])('waves are parsed', (value, expected) => {
  expect(parseWave(value)).toEqual(expected);
});

test('waving back meets', () => {
  const waves = new Waves();

  expect(waves.send('0')).toBe('sent');
  expect(waves.receive('0', 'foo')).toBe('met');
  expect(waves.receive('0', 'foo')).toBeUndefined();
  expect(waves.receive('0', 'bar')).toBe('received');
  expect(waves.send('0')).toBe('met');
  expect(waves.send('0')).toBe('sent');
});
