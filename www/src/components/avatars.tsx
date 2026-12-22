import { Avatar } from '@/components/avatar';
import type { Participant } from '@/lib/session';
import { cn } from '@/lib/utils';

const MAX_AVATARS = 4;

export function Avatars({
  alone,
  following,
  onFollow,
  onRename,
  participants,
  resting,
}: {
  alone: boolean;
  following: string | undefined;
  onFollow: (peer: string | undefined) => void;
  onRename: () => void;
  participants: Participant[];
  resting: ReadonlySet<string>;
}) {
  const ordered = [
    ...participants.filter(({ self }) => self),
    ...participants.filter(({ self }) => !self),
  ];

  const hidden = ordered.slice(MAX_AVATARS);

  return (
    <ul aria-label='People here' className='flex items-center gap-0.5 sm:gap-1'>
      {ordered
        .slice(0, MAX_AVATARS)
        .map(({ animal, color, name, peer, self }) => {
          const followed = peer === following;

          const label = self
            ? `${name} (you). Change your name or animal`
            : `${followed ? 'Stop following' : 'Follow'} ${name}`;

          return (
            <li
              className={cn(
                'motion-safe:animate-arrive',
                alone && !self && 'max-sm:hidden'
              )}
              key={peer}
            >
              <button
                aria-label={label}
                aria-pressed={self ? undefined : followed}
                className={cn(
                  'relative block press cursor-pointer rounded-full outline-none after:absolute after:-inset-x-0.5 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
                  followed && 'ring-2 ring-foreground'
                )}
                disabled={alone && !self}
                onClick={() => {
                  if (self) {
                    onRename();
                  } else {
                    onFollow(followed ? undefined : peer);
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
            </li>
          );
        })}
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
  );
}
