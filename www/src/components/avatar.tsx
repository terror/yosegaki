import type { Person } from '@/lib/person';
import { personBackgrounds } from '@/lib/person-styles';
import { cn } from '@/lib/utils';

export function Avatar({ color, name }: Person) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6.5 shrink-0 items-center justify-center rounded-full text-flag text-person-foreground',
        personBackgrounds[color]
      )}
    >
      {String.fromCodePoint(name.codePointAt(0)!).toUpperCase()}
    </span>
  );
}
