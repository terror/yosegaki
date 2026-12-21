import type { Segment } from '@/lib/history';
import { personBackgrounds } from '@/lib/person-styles';
import { cn } from '@/lib/utils';

export function Timeline({
  label,
  length,
  onChange,
  position,
  segments,
}: {
  label: string;
  length: number;
  onChange: (position: number) => void;
  position: number;
  segments: Segment[];
}) {
  return (
    <div className='relative h-11 grow'>
      <div className='absolute inset-x-2.5 top-1/2 h-1.5 -translate-y-1/2'>
        {segments.map(({ author, from, to }) => (
          <span
            className={cn(
              'absolute h-full rounded-full',
              author.color
                ? personBackgrounds[author.color]
                : 'bg-muted-foreground'
            )}
            key={from}
            style={{
              left: `${(from / length) * 100}%`,
              width: `max(1px, calc(${((to - from) / length) * 100}% - 2px))`,
            }}
          />
        ))}
      </div>
      <input
        aria-label='Point in history'
        aria-valuetext={label}
        className='absolute inset-0 timeline size-full cursor-pointer'
        max={length}
        min={0}
        onChange={(event) => {
          onChange(event.target.valueAsNumber);
        }}
        type='range'
        value={position}
      />
    </div>
  );
}
