import type { Animal, Mood } from '@/lib/animal';
import { animalArt } from '@/lib/animal-art';
import type { Color } from '@/lib/person';
import { cn } from '@/lib/utils';
import type { CSSProperties } from 'react';

export function AnimalFigure({
  animal,
  className,
  color,
  mood = 'awake',
  style,
}: {
  animal: Animal;
  className?: string;
  color: Color;
  mood?: Mood;
  style?: CSSProperties & { '--look-x'?: number; '--look-y'?: number };
}) {
  return (
    <svg
      aria-hidden
      className={cn('animal', className)}
      dangerouslySetInnerHTML={{ __html: animalArt[animal] }}
      data-mood={mood}
      data-person={color}
      style={style}
      viewBox='0 0 64 64'
    />
  );
}
