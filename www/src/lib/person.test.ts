import { loadPerson, parsePerson } from '@/lib/person';
import { expect, test } from 'bun:test';

test('person is remembered', () => {
  expect(loadPerson()).toEqual(loadPerson());
});

test('invalid people are rejected', () => {
  expect(parsePerson({ color: 'blue', name: ' foo ' })).toEqual({
    color: 'blue',
    name: 'foo',
  });
  expect(parsePerson({ color: 'foo', name: 'foo' })).toBeUndefined();
  expect(parsePerson({ color: 'blue', name: 0 })).toBeUndefined();
  expect(parsePerson({ color: 'blue', name: ' ' })).toBeUndefined();
  expect(parsePerson(null)).toBeUndefined();
});
