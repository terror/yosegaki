import { Avatar } from '@/components/avatar';
import { arrive } from '@/lib/motion';
import type { Person } from '@/lib/person';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';

const MAX_FACES = 3;

export function Faces({
  className,
  people,
}: {
  className?: string;
  people: Person[];
}) {
  return (
    <span className='flex gap-0.5 empty:hidden'>
      <AnimatePresence initial={false}>
        {people.slice(0, MAX_FACES).map((person) => (
          <m.span
            {...arrive}
            className='flex'
            key={`${person.color} ${person.name}`}
          >
            <Avatar {...person} className={className} />
          </m.span>
        ))}
      </AnimatePresence>
    </span>
  );
}
