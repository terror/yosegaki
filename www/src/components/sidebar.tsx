import { Avatar } from '@/components/avatar';
import { DocumentLink } from '@/components/document-link';
import { Mark } from '@/components/mark';
import { Button } from '@/components/ui/button';
import { describePresence } from '@/lib/describe';
import type { People } from '@/lib/people';
import type { Recent } from '@/lib/recents';
import { paletteShortcut } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { PanelLeftIcon, PlusIcon, SearchIcon } from 'lucide-react';

const ITEM =
  'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-accent pointer-coarse:min-h-11';

const MAX_AVATARS = 3;

export function Sidebar({
  className,
  documentId,
  documents,
  onCreate,
  onHide,
  onOpen,
  onSearch,
  people,
  width,
}: {
  className?: string;
  documentId: string | undefined;
  documents: Recent[];
  onCreate: () => void;
  onHide: () => void;
  onOpen: (documentId: string | undefined) => void;
  onSearch: () => void;
  people: People;
  width?: number;
}) {
  return (
    <nav
      aria-label='Documents'
      className={cn(
        'flex shrink-0 flex-col gap-5 bg-sidebar px-2.5 py-3',
        className
      )}
      style={{ width }}
    >
      <div className='flex items-center gap-1'>
        <DocumentLink
          className='flex h-8 flex-1 items-center gap-2 rounded-md px-2 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11'
          documentId={undefined}
          onOpen={onOpen}
        >
          <Mark className='size-5' />
          yosegaki
        </DocumentLink>
        <Button
          aria-label='Hide sidebar'
          className='pointer-coarse:size-11'
          onClick={onHide}
          size='icon'
          title='Hide sidebar'
          variant='ghost'
        >
          <PanelLeftIcon strokeWidth={1.75} />
        </Button>
      </div>
      <div className='flex flex-col gap-0.5'>
        <button className={ITEM} onClick={onSearch} type='button'>
          <SearchIcon className='size-4' strokeWidth={1.75} />
          <span className='flex-1'>Search</span>
          <kbd className='rounded-sm bg-muted px-1.5 font-sans text-flag text-muted-foreground pointer-coarse:hidden'>
            {paletteShortcut}
          </kbd>
        </button>
        <button className={ITEM} onClick={onCreate} type='button'>
          <PlusIcon className='size-4' strokeWidth={1.75} />
          New document
        </button>
      </div>
      {documents.length > 0 && (
        <div className='flex min-h-0 flex-1 flex-col gap-0.5'>
          <h2 className='px-2 py-1 text-caption text-muted-foreground'>
            Documents
          </h2>
          <ul className='-m-0.5 flex min-h-0 flex-col gap-0.5 overflow-y-auto p-0.5'>
            {documents.map(({ id, title }) => {
              const present = people[id] ?? [];

              return (
                <li key={id}>
                  <DocumentLink
                    aria-current={id === documentId ? 'page' : undefined}
                    className={ITEM}
                    documentId={id}
                    onOpen={onOpen}
                    title={describePresence(present) || title}
                  >
                    <span className='min-w-0 flex-1 truncate'>{title}</span>
                    {present.length > 0 && (
                      <span className='flex'>
                        {present.slice(0, MAX_AVATARS).map((person) => (
                          <Avatar
                            {...person}
                            className='size-5 text-[10px] ring-2 ring-sidebar not-first:-ml-1.5'
                            key={`${person.color} ${person.name}`}
                          />
                        ))}
                      </span>
                    )}
                  </DocumentLink>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </nav>
  );
}
