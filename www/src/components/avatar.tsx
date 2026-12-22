import { AnimalFigure } from '@/components/animal';
import type { Mood } from '@/lib/animal';
import type { Person } from '@/lib/person';
import { cn } from '@/lib/utils';

export function Avatar({
  animal,
  away = false,
  className,
  color,
  mood,
}: Pick<Person, 'animal' | 'color'> & {
  away?: boolean;
  className?: string;
  mood?: Mood;
}) {
  return (
    <span
      aria-hidden
      className={cn('nook size-6.5', className)}
      data-away={away || undefined}
      data-person={color}
    >
      <AnimalFigure animal={animal} color={color} mood={mood} />
    </span>
  );
}
