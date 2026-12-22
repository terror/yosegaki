import { animalArt } from '@/lib/animal-art';

export const ANIMALS = [
  'badger',
  'crane',
  'fox',
  'hare',
  'heron',
  'lynx',
  'marten',
  'otter',
  'owl',
  'robin',
  'seal',
  'wren',
] as const;

const NAMESPACE = 'http://www.w3.org/2000/svg';

export type Animal = (typeof ANIMALS)[number];

export type Mood = 'awake' | 'dozing' | 'happy';

export function animalFor(name: string): Animal {
  const words = name.toLowerCase().split(/\s+/);

  const sum = Array.from(name, (character) => character.codePointAt(0)!).reduce(
    (sum, code) => sum + code,
    0
  );

  return (
    ANIMALS.find((animal) => words.includes(animal)) ??
    ANIMALS[sum % ANIMALS.length]
  );
}

export function animalName(animal: Animal): string {
  return animal.charAt(0).toUpperCase() + animal.slice(1);
}

export function createAnimal(animal: Animal): SVGSVGElement {
  const svg = document.createElementNS(NAMESPACE, 'svg');

  svg.setAttribute('class', 'animal');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.innerHTML = animalArt[animal];

  return svg;
}

export function parseAnimal(value: unknown): Animal | undefined {
  return ANIMALS.find((animal) => animal === value);
}
