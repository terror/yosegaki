import { Timeline } from '@/components/timeline';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { describePeople, describeTime } from '@/lib/describe';
import { History } from '@/lib/history';
import { fade } from '@/lib/motion';
import { createPastEditor } from '@/lib/past-editor';
import { personBackgrounds } from '@/lib/person-styles';
import type { Session } from '@/lib/session';
import { cn } from '@/lib/utils';
import type { Version } from '@/lib/versions';
import type { OpId } from 'loro-crdt';
import { RotateCcwIcon } from 'lucide-react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState } from 'react';

type Entry = {
  caption: string;
  frontiers: OpId[];
  key: string;
  position: number;
  title: string;
};

function entries(history: History, versions: Version[]): Entry[] {
  const { length } = history;

  const named = versions
    .filter(({ frontiers }) => history.contains(frontiers))
    .toSorted((a, b) => b.timestamp - a.timestamp)
    .map(({ author, frontiers, id, name }) => ({
      caption: `Named by ${author}`,
      frontiers,
      key: id,
      position: history.position(frontiers),
      title: name,
    }));

  const moments = history.moments();

  const unnamed = moments
    .filter(
      ({ position }) =>
        position !== length &&
        named.every((other) => other.position !== position)
    )
    .map(({ authors, position, timestamp }) => ({
      caption: describePeople(authors),
      frontiers: history.frontiers(position),
      key: `moment-${position}`,
      position,
      title: describeTime(timestamp),
    }));

  const now = {
    caption: describePeople(moments.at(-1)?.authors ?? []),
    frontiers: history.frontiers(length),
    key: 'now',
    position: length,
    title: 'Now',
  };

  const [starter] = history.authors(1);

  const blank = {
    caption: starter ? `${starter.name} started the document` : '',
    frontiers: [],
    key: 'blank',
    position: 0,
    title: 'Blank page',
  };

  return [
    now,
    ...[...named, ...unnamed].toSorted((a, b) => b.position - a.position),
    ...(length > 0 ? [blank] : []),
  ];
}

function NameForm({
  name: initial,
  onSave,
}: {
  name: string;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);

  const next = name.trim();

  return (
    <form
      className='flex gap-2'
      onSubmit={(event) => {
        event.preventDefault();
        onSave(next);
      }}
    >
      <Input
        aria-label='Version name'
        maxLength={80}
        onChange={(event) => {
          setName(event.target.value);
        }}
        placeholder='Name this version'
        value={name}
      />
      <Button disabled={next === initial} type='submit' variant='outline'>
        {initial && !next ? 'Remove' : 'Save'}
      </Button>
    </form>
  );
}

export function Past({
  onClose,
  session,
  title,
  versions,
}: {
  onClose: () => void;
  session: Session;
  title: string;
  versions: Version[];
}) {
  const [history] = useState(() => new History(session.doc));

  const parent = useRef<HTMLDivElement>(null);

  const list = entries(history, versions);

  const [selected, setSelected] = useState(() => ({
    frontiers: history.frontiers(history.length),
    key: 'now',
    position: history.length,
  }));

  useEffect(() => createPastEditor(parent.current!, history), [history]);

  const select = ({
    frontiers,
    key,
    position,
  }: Pick<Entry, 'frontiers' | 'key' | 'position'>) => {
    history.checkout(frontiers);
    setSelected({ frontiers, key, position });
  };

  const { frontiers, key, position } = selected;

  const timestamp = history.timestamp(position);

  const now = position === history.length && key === 'now';

  const label = now
    ? 'Now'
    : timestamp === undefined
      ? 'Blank page'
      : describeTime(timestamp);

  const named = versions.find(({ id }) => id === key);

  const [first] = history.segments();

  return (
    <m.section
      {...fade}
      aria-label='History'
      className='absolute inset-0 z-10 flex flex-col bg-background'
    >
      <header className='flex min-h-14 shrink-0 items-center gap-2 border-b px-3 sm:min-h-13 sm:border-b-0 sm:pl-5'>
        <h2 className='truncate font-medium'>{title}</h2>
        <output className='shrink-0 text-caption text-muted-foreground'>
          Viewing {named?.name ?? label}
        </output>
        <div className='ml-auto flex shrink-0 items-center gap-1 sm:gap-2'>
          <Button
            className='pointer-coarse:h-11'
            onClick={onClose}
            variant='ghost'
          >
            Back to now
          </Button>
          {!session.viewing && (
            <Button
              className='pointer-coarse:h-11'
              disabled={now}
              onClick={() => {
                session.restore(frontiers);
                onClose();
              }}
            >
              <RotateCcwIcon strokeWidth={1.75} />
              Restore
            </Button>
          )}
        </div>
      </header>
      <div className='flex min-h-0 flex-1'>
        <div className='min-w-0 flex-1' ref={parent} />
        <aside
          aria-label='Versions'
          className='flex w-84 shrink-0 flex-col gap-3 overflow-y-auto pt-14 pr-5 pb-6 max-md:hidden'
        >
          <h3 className='px-2 font-medium'>Versions</h3>
          {history.length > 0 && !session.viewing && (
            <NameForm
              key={`${key} ${named?.name ?? ''}`}
              name={named?.name ?? ''}
              onSave={(name) => {
                session.nameVersion(name, frontiers, named?.id);
              }}
            />
          )}
          <ul className='flex flex-col gap-0.5'>
            {list.map((entry) => (
              <li key={entry.key}>
                <button
                  aria-current={entry.key === key}
                  className='flex w-full cursor-pointer flex-col rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-current:bg-accent'
                  onClick={() => {
                    select(entry);
                  }}
                  type='button'
                >
                  <span className='truncate font-medium'>{entry.title}</span>
                  <span className='truncate text-caption text-muted-foreground'>
                    {entry.caption}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {position > 0 && (
            <>
              <h3 className='mt-3 px-2 font-medium'>Written by</h3>
              <ul className='flex flex-col gap-2 px-2'>
                {history.authors(position).map(({ color, name }) => (
                  <li
                    className='flex items-center gap-2'
                    key={`${color} ${name}`}
                  >
                    <span
                      className={cn(
                        'size-3 rounded-full',
                        color ? personBackgrounds[color] : 'bg-muted-foreground'
                      )}
                    />
                    <span className='truncate'>{name}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
      {first && (
        <footer className='flex shrink-0 items-center gap-2 px-3 py-2 text-caption text-muted-foreground sm:px-5'>
          <span>{describeTime(history.timestamp(1) ?? 0)}</span>
          <Timeline
            label={label}
            length={history.length}
            onChange={(position) => {
              select({
                frontiers: history.frontiers(position),
                key: position === history.length ? 'now' : `moment-${position}`,
                position,
              });
            }}
            position={position}
            segments={history.segments()}
          />
          <span>Now</span>
        </footer>
      )}
    </m.section>
  );
}
