import type { Value } from 'loro-crdt';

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

const ANIMALS = [
  'Badger',
  'Crane',
  'Fox',
  'Hare',
  'Heron',
  'Lynx',
  'Marten',
  'Otter',
  'Owl',
  'Robin',
  'Seal',
  'Wren',
];

const MAX_NAME_LENGTH = 40;

const STORAGE_KEY = 'person';

export type Color = (typeof COLORS)[number];

export type Person = {
  color: Color;
  name: string;
};

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)];
}

export function parsePerson(value: Value | undefined): Person | undefined {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  ) {
    return undefined;
  }

  const color = COLORS.find((color) => color === value.color);

  const name =
    typeof value.name === 'string'
      ? value.name.trim().slice(0, MAX_NAME_LENGTH)
      : '';

  return color && name ? { color, name } : undefined;
}

function storedPerson(): Person | undefined {
  try {
    return parsePerson(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return undefined;
  }
}

export function loadPerson(): Person {
  const stored = storedPerson();

  if (stored) {
    return stored;
  }

  const person = {
    color: pick(COLORS),
    name: `${pick(ADJECTIVES)} ${pick(ANIMALS)}`,
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(person));
  } catch {
    return person;
  }

  return person;
}
