import { personBackgrounds } from '@/lib/person-styles';
import type { Participant } from '@/lib/session';
import { cn } from '@/lib/utils';

const MAX_AVATARS = 4;

export function Avatars({
  following,
  onFollow,
  onRename,
  participants,
}: {
  following: string | undefined;
  onFollow: (peer: string | undefined) => void;
  onRename: () => void;
  participants: Participant[];
}) {
  const ordered = [
    ...participants.filter(({ self }) => self),
    ...participants.filter(({ self }) => !self),
  ];

  const hidden = ordered.slice(MAX_AVATARS);

  return (
    <ul aria-label='People here' className='flex items-center'>
      {ordered.slice(0, MAX_AVATARS).map(({ color, name, peer, self }) => {
        const followed = peer === following;

        const label = self
          ? `${name} (you). Change your name`
          : `${followed ? 'Stop following' : 'Follow'} ${name}`;

        return (
          <li className='not-first:-ml-1.5' key={peer}>
            <button
              aria-label={label}
              aria-pressed={self ? undefined : followed}
              className={cn(
                'relative flex size-6.5 cursor-pointer items-center justify-center rounded-full text-flag text-person-foreground ring-2 ring-background outline-none after:absolute after:-inset-x-0.5 after:-inset-y-2.5 focus-visible:z-10 focus-visible:ring-ring',
                personBackgrounds[color],
                followed && 'z-10 ring-foreground'
              )}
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
              {String.fromCodePoint(name.codePointAt(0)!).toUpperCase()}
            </button>
          </li>
        );
      })}
      {hidden.length > 0 && (
        <li
          className='ml-1.5 text-caption text-muted-foreground'
          title={hidden.map(({ name }) => name).join(', ')}
        >
          +{hidden.length}
        </li>
      )}
    </ul>
  );
}
