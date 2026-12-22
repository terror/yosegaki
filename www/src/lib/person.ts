import {
  type Animal,
  animalFor,
  animalName,
  ANIMALS,
  parseAnimal,
} from '@/lib/animal';
import { readStorage, writeStorage } from '@/lib/storage';

export const COLORS = [
  'blue',
  'green',
  'orange',
  'pink',
  'teal',
  'violet',
] as const;

const ADJECTIVES = [
  'Bright',
  'Calm',
  'Clever',
  'Gentle',
  'Kind',
  'Merry',
  'Nimble',
  'Quiet',
  'Swift',
  'Warm',
];

export const MAX_NAME_LENGTH = 40;

const STORAGE_KEY = 'person';

export type Color = (typeof COLORS)[number];

export type Person = {
  animal: Animal;
  color: Color;
  name: string;
};

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)];
}

export function parsePerson(value: unknown): Person | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const person: { animal?: unknown; color?: unknown; name?: unknown } = value;

  const color = COLORS.find((color) => color === person.color);

  const name =
    typeof person.name === 'string'
      ? person.name.trim().slice(0, MAX_NAME_LENGTH)
      : '';

  return color && name
    ? { animal: parseAnimal(person.animal) ?? animalFor(name), color, name }
    : undefined;
}

export function loadPerson(): Person {
  const stored = parsePerson(readStorage(STORAGE_KEY));

  if (stored) {
    return stored;
  }

  const animal = pick(ANIMALS);

  const person = {
    animal,
    color: pick(COLORS),
    name: `${pick(ADJECTIVES)} ${animalName(animal)}`,
  };

  savePerson(person);

  return person;
}

export function savePerson(person: Person): void {
  writeStorage(STORAGE_KEY, person);
}
