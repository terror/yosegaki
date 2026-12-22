import { animalFor, ANIMALS, createAnimal } from '@/lib/animal';
import { expect, test } from 'bun:test';

test.each([
  ['Clever Otter', 'otter'],
  ['foo', 'badger'],
  ['bar', 'robin'],
] as const)('%s is drawn as a %s', (name, animal) => {
  expect(animalFor(name)).toBe(animal);
});

test.each(ANIMALS)('%s has every part', (animal) => {
  expect(
    [...createAnimal(animal).querySelectorAll('g')].map(({ classList }) =>
      classList.toString()
    )
  ).toEqual([
    'a-head',
    'a-ears',
    'a-face',
    'a-eyes',
    'a-open',
    'a-closed',
    'a-happy',
    'a-nose',
  ]);
});
