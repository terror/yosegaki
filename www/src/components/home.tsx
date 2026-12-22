import { AnimalFigure } from '@/components/animal';
import { Avatar } from '@/components/avatar';
import { DocumentLink } from '@/components/document-link';
import { Mark } from '@/components/mark';
import { NameDialog } from '@/components/name-dialog';
import { Palette } from '@/components/palette';
import { Button } from '@/components/ui/button';
import type { Dialog } from '@/hooks/use-dialog';
import { useFileDrop } from '@/hooks/use-file-drop';
import { describeDay, describePresence } from '@/lib/describe';
import { documentIcon } from '@/lib/document-icon';
import { readMarkdown } from '@/lib/import';
import type { People } from '@/lib/people';
import { loadPerson, savePerson } from '@/lib/person';
import type { Recent } from '@/lib/recents';
import { cn } from '@/lib/utils';
import { ArrowUpIcon, FileUpIcon, LinkIcon } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

const GAZE_LENGTH = 48;

const MAX_AVATARS = 3;

const MAX_DOCUMENTS = 8;

export function Home({
  dialog,
  documents,
  menu,
  onCreate,
  onDialogChange,
  onOpen,
  people,
}: {
  dialog: Dialog | undefined;
  documents: Recent[];
  menu: ReactNode;
  onCreate: (initial?: string, cursor?: number) => void;
  onDialogChange: (dialog: Dialog | undefined) => void;
  onOpen: (documentId: string | undefined) => void;
  people: People;
}) {
  const [line, setLine] = useState('');

  const [person, setPerson] = useState(loadPerson);

  const [error, setError] = useState('');

  const field = useRef<HTMLInputElement>(null);

  const picker = useRef<HTMLInputElement>(null);

  const importFile = async (file: File) => {
    try {
      onCreate(await readMarkdown(file), 0);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'That file can’t be opened.'
      );
    }
  };

  const dragging = useFileDrop((file) => void importFile(file));

  const pick = () => {
    picker.current?.click();
  };

  const colors = [
    ...new Set(
      [person, ...Object.values(people).flat()].map(({ color }) => color)
    ),
  ];

  useEffect(() => {
    if (matchMedia('(pointer: fine)').matches) {
      field.current?.focus();
    }
  }, []);

  return (
    <div className='relative flex min-w-0 flex-1 flex-col'>
      <title>yosegaki</title>
      <div className='absolute top-1.5 left-2'>{menu}</div>
      <main className='flex min-h-0 flex-1 flex-col items-center overflow-y-auto'>
        <div className='flex w-full max-w-160 flex-col gap-13 px-5 pt-20 pb-12 sm:px-6 sm:pt-42 lg:gap-7'>
          <div className='flex flex-col items-center gap-4'>
            <Mark assemble className='size-10' colors={colors} />
            <h1 className='text-center text-title'>What are we writing?</h1>
          </div>
          <form
            className={cn(
              'relative flex flex-col gap-7 rounded-xl bg-popover pt-4 pr-3 pb-3 pl-4.5 shadow-popover',
              dragging && 'outline-2 outline-foreground'
            )}
            onSubmit={(event) => {
              event.preventDefault();

              const text = line.trim();

              if (!text) {
                onCreate();
              } else if (text.startsWith('#')) {
                onCreate(`${text}\n\n`);
              } else {
                onCreate(`# ${text}\n\n`);
              }
            }}
          >
            <div
              aria-hidden
              className='pointer-events-none absolute right-12 bottom-full h-14 w-16 overflow-x-visible overflow-y-clip pt-2'
            >
              <AnimalFigure
                animal={person.animal}
                className='size-16 motion-safe:animate-peek'
                color={person.color}
                mood={dragging ? 'happy' : 'awake'}
                style={
                  {
                    '--look-x':
                      Math.min(line.length, GAZE_LENGTH) / GAZE_LENGTH - 1,
                    '--look-y': 1,
                  } as CSSProperties
                }
              />
            </div>
            <input
              aria-label='Title or first line'
              className='w-full bg-transparent text-body outline-none placeholder:text-muted-foreground'
              enterKeyHint='go'
              onChange={(event) => {
                setLine(event.target.value);
              }}
              placeholder={
                dragging
                  ? 'Drop a Markdown file to open it'
                  : 'Start with a title or a first line'
              }
              ref={field}
              value={line}
            />
            <div className='flex items-center gap-2'>
              <LinkIcon
                className='size-4 shrink-0 text-muted-foreground'
                strokeWidth={1.75}
              />
              <span className='flex-1 text-caption text-muted-foreground'>
                Anyone with the link can edit
              </span>
              <input
                accept='.md,.markdown,.txt,text/markdown,text/plain'
                aria-label='Markdown file'
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];

                  if (file) {
                    void importFile(file);
                  }

                  event.target.value = '';
                }}
                ref={picker}
                type='file'
              />
              <Button
                aria-label='Open a Markdown file'
                className='rounded-full pointer-coarse:size-11'
                onClick={pick}
                size='icon'
                title='Open a Markdown file'
                variant='ghost'
              >
                <FileUpIcon strokeWidth={1.75} />
              </Button>
              <Button
                aria-label='Create document'
                className='rounded-full pointer-coarse:size-11'
                size='icon'
                type='submit'
              >
                <ArrowUpIcon strokeWidth={1.75} />
              </Button>
            </div>
          </form>
          {error && (
            <p
              className='-mt-4 px-2 text-caption text-destructive'
              role='alert'
            >
              {error}
            </p>
          )}
          {documents.length > 0 && (
            <section aria-labelledby='recent' className='flex flex-col gap-0.5'>
              <h2
                className='px-2 py-1 text-caption text-muted-foreground'
                id='recent'
              >
                Recent
              </h2>
              <ul className='flex flex-col gap-0.5'>
                {documents
                  .slice(0, MAX_DOCUMENTS)
                  .map(({ editedAt, id, title }) => {
                    const present = people[id] ?? [];

                    const Icon = documentIcon(id);

                    return (
                      <li key={id}>
                        <DocumentLink
                          className='flex min-h-11 items-center gap-2 rounded-md px-2 py-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring'
                          documentId={id}
                          onOpen={onOpen}
                        >
                          <Icon
                            className='size-4 shrink-0'
                            strokeWidth={1.75}
                          />
                          <span className='min-w-0 flex-1 truncate'>
                            {title}
                          </span>
                          <span className='max-w-1/2 truncate text-caption text-muted-foreground'>
                            {describePresence(present) ||
                              (editedAt > 0 &&
                                `Edited ${describeDay(editedAt)}`)}
                          </span>
                          {present.length > 0 && (
                            <span className='flex gap-0.5'>
                              {present.slice(0, MAX_AVATARS).map((person) => (
                                <Avatar
                                  {...person}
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
            </section>
          )}
        </div>
      </main>
      <Palette
        actions={[]}
        documentId={undefined}
        onCreate={onCreate}
        onImport={pick}
        onOpen={onOpen}
        onOpenChange={(open) => {
          onDialogChange(open ? 'palette' : undefined);
        }}
        onRename={() => {
          onDialogChange('name');
        }}
        open={dialog === 'palette'}
      />
      <NameDialog
        onOpenChange={(open) => {
          onDialogChange(open ? 'name' : undefined);
        }}
        onSave={(person) => {
          savePerson(person);
          setPerson(person);
          onDialogChange(undefined);
        }}
        open={dialog === 'name'}
        person={person}
      />
    </div>
  );
}
