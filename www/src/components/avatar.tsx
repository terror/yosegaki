import type { Person } from '@/lib/person';
import { personBackgrounds } from '@/lib/person-styles';
import { cn } from '@/lib/utils';

export function Avatar({
  className,
  color,
  name,
}: Person & { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-6.5 shrink-0 items-center justify-center rounded-full text-flag text-person-foreground',
        personBackgrounds[color],
        className
      )}
    >
      {String.fromCodePoint(name.codePointAt(0)!).toUpperCase()}
    </span>
  );
}
