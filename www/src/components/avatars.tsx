import { Avatar } from '@/components/avatar';
import { PersonCard } from '@/components/person-card';
import { arrive } from '@/lib/motion';
import type { Participant } from '@/lib/session';
import { cn } from '@/lib/utils';
import type { Greeting } from '@/lib/waves';
import { Popover } from '@base-ui/react/popover';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';

const GREETING_DURATION = 4500;

const HOVER_INTERVAL = 1000;

const MAX_AVATARS = 4;

const SIGNS_OF_LIFE = ['keydown', 'pointerdown', 'pointermove'] as const;

export function Avatars({
  alone,
  following,
  greeting,
  onDismiss,
  onFollow,
  onRename,
  onWave,
  participants,
  resting,
}: {
  alone: boolean;
  following: string | undefined;
  greeting: Greeting | undefined;
  onDismiss: () => void;
  onFollow: (peer: string | undefined) => void;
  onRename: () => void;
  onWave: (peer: string) => void;
  participants: Participant[];
  resting: ReadonlySet<string>;
}) {
  const card = useRef<HTMLDivElement>(null);

  const list = useRef<HTMLUListElement>(null);

  const [opened, setOpened] = useState<string>();

  const [last, setLast] = useState<Participant>();

  const ordered = [
    ...participants.filter(({ self }) => self),
    ...participants.filter(({ self }) => !self),
  ];

  const hidden = ordered.slice(MAX_AVATARS);

  const shown = alone ? undefined : (greeting?.peer ?? opened);

  const participant = participants.find(({ peer }) => peer === shown);

  if (participant && participant !== last) {
    setLast(participant);
  }

  const person = participant ?? last;

  const close = () => {
    setOpened(undefined);

    if (greeting) {
      onDismiss();
    }
  };

  useEffect(() => {
    if (!greeting) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    const expire = () => {
      if (
        greeting.stage === 'received' &&
        card.current?.matches(':hover, :focus-within')
      ) {
        timer = setTimeout(expire, HOVER_INTERVAL);
      } else {
        onDismiss();
      }
    };

    const start = () => {
      timer ??= setTimeout(expire, GREETING_DURATION);
    };

    if (greeting.stage !== 'received') {
      start();
    }

    for (const sign of SIGNS_OF_LIFE) {
      window.addEventListener(sign, start);
    }

    return () => {
      clearTimeout(timer);

      for (const sign of SIGNS_OF_LIFE) {
        window.removeEventListener(sign, start);
      }
    };
  }, [greeting, onDismiss]);

  return (
    <>
      <ul
        aria-label='People here'
        className='relative flex items-center gap-0.5 sm:gap-1'
        ref={list}
      >
        <AnimatePresence initial={false} mode='popLayout'>
          {ordered
            .slice(0, MAX_AVATARS)
            .map(({ animal, color, name, peer, self }) => {
              const followed = peer === following;

              const label = self
                ? `${name} (you). Change your name or animal`
                : name;

              return (
                <m.li
                  {...arrive}
                  className={cn(alone && !self && 'max-sm:hidden')}
                  data-peer={peer}
                  key={peer}
                  layout='position'
                >
                  <button
                    aria-expanded={self ? undefined : peer === shown}
                    aria-haspopup={self ? undefined : 'dialog'}
                    aria-label={label}
                    className={cn(
                      'relative block press cursor-pointer rounded-full outline-none after:absolute after:-inset-x-0.5 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
                      followed && 'ring-2 ring-foreground'
                    )}
                    disabled={alone && !self}
                    onClick={() => {
                      if (self) {
                        onRename();
                      } else if (peer === shown) {
                        close();
                      } else {
                        close();
                        setOpened(peer);
                      }
                    }}
                    title={label}
                    type='button'
                  >
                    <Avatar
                      animal={animal}
                      away={alone && !self}
                      className='size-7.5'
                      color={color}
                      mood={resting.has(peer) ? 'dozing' : 'awake'}
                    />
                  </button>
                </m.li>
              );
            })}
        </AnimatePresence>
        {hidden.length > 0 && (
          <li
            className={cn(
              'ml-1.5 text-caption text-muted-foreground',
              alone && 'max-sm:hidden'
            )}
            title={hidden.map(({ name }) => name).join(', ')}
          >
            +{hidden.length}
          </li>
        )}
      </ul>
      {person && (
        <Popover.Root
          key={person.peer}
          onOpenChange={(open, { event }) => {
            if (!open && !list.current?.contains(event.target as Node | null)) {
              close();
            }
          }}
          open={participant !== undefined}
        >
          <Popover.Portal>
            <Popover.Positioner
              align='end'
              anchor={() =>
                list.current?.querySelector(`[data-peer="${person.peer}"]`) ??
                list.current
              }
              className='z-50'
              collisionPadding={8}
              sideOffset={10}
            >
              <Popover.Popup
                aria-label={person.name}
                className='grid w-70 origin-(--transform-origin) surface gap-3 rounded-xl bg-popover p-3 text-popover-foreground shadow-popover outline-none'
                initialFocus={opened === undefined ? false : undefined}
                ref={card}
              >
                <PersonCard
                  compact={opened !== person.peer}
                  followed={person.peer === following}
                  greeting={greeting}
                  onFollow={() => {
                    close();
                    onFollow(
                      person.peer === following ? undefined : person.peer
                    );
                  }}
                  onWave={() => {
                    onWave(person.peer);
                  }}
                  person={person}
                  resting={resting.has(person.peer)}
                  self={participants.find(({ self }) => self)}
                />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
    </>
  );
}
