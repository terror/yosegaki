import type { Color } from '@/lib/person';
import { cn } from '@/lib/utils';
import type { ComponentProps } from 'react';

const BARS = [
  { delay: '', height: 4, width: 11, x: 3, y: 3 },
  { delay: '[animation-delay:40ms]', height: 11, width: 4, x: 17, y: 3 },
  { delay: '[animation-delay:80ms]', height: 4, width: 11, x: 10, y: 17 },
  { delay: '[animation-delay:120ms]', height: 11, width: 4, x: 3, y: 10 },
];

export function Mark({
  assemble = false,
  colors = [],
  ...props
}: ComponentProps<'svg'> & { assemble?: boolean; colors?: Color[] }) {
  return (
    <svg
      aria-hidden
      fill='currentColor'
      overflow='visible'
      viewBox='0 0 24 24'
      {...props}
    >
      {BARS.map(({ delay, ...bar }, index) => (
        <rect
          {...bar}
          className={cn(
            'origin-[12px_12px] transition-[fill]',
            assemble && 'motion-safe:animate-assemble',
            assemble && delay
          )}
          fill={
            index < colors.length
              ? `var(--person-${colors[index]})`
              : 'currentColor'
          }
          key={index}
          rx='2'
        />
      ))}
    </svg>
  );
}
