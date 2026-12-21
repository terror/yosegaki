import type { Color } from '@/lib/person';
import type { Participant } from '@/lib/session';
import { cn } from '@/lib/utils';

const BACKGROUNDS: Record<Color, string> = {
  blue: 'bg-person-blue',
  green: 'bg-person-green',
  orange: 'bg-person-orange',
  pink: 'bg-person-pink',
  teal: 'bg-person-teal',
  violet: 'bg-person-violet',
};

export function Avatars({ participants }: { participants: Participant[] }) {
  return (
    <ul aria-label='People here' className='flex'>
      {participants.map(({ color, name, peer, self }) => {
        const label = self ? `${name} (you)` : name;

        return (
          <li
            className={cn(
              'flex size-6.5 items-center justify-center rounded-full text-flag text-person-foreground ring-2 ring-background not-first:-ml-1.5',
              BACKGROUNDS[color]
            )}
            key={peer}
            title={label}
          >
            <span aria-hidden>
              {String.fromCodePoint(name.codePointAt(0)!).toUpperCase()}
            </span>
            <span className='sr-only'>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}
