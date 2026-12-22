import { Avatars } from '@/components/avatars';
import { type Confirmation, ConfirmDialog } from '@/components/confirm-dialog';
import { DraftBar } from '@/components/draft-bar';
import { Editor, type EditorHandle } from '@/components/editor';
import { Gone } from '@/components/gone';
import { NameDialog } from '@/components/name-dialog';
import { type Action, Palette } from '@/components/palette';
import { Past } from '@/components/past';
import { Reveal } from '@/components/reveal';
import { ReviewPanel } from '@/components/review-panel';
import { Share } from '@/components/share';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCopyLink } from '@/hooks/use-copy-link';
import type { Dialog } from '@/hooks/use-dialog';
import { useRecents } from '@/hooks/use-recents';
import { deleteDocument, turnOffViewLinks } from '@/lib/documents';
import { download, fileName, toPage } from '@/lib/export';
import { embedImages, linkImages } from '@/lib/images';
import { savePerson } from '@/lib/person';
import { enablePrinting, printDocument } from '@/lib/print';
import { recents } from '@/lib/recents';
import type { Session, Snapshot } from '@/lib/session';
import { cn } from '@/lib/utils';
import { fetchViewLink } from '@/lib/view-link';
import {
  CircleMinusIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  FileCodeIcon,
  FilePenIcon,
  FileTextIcon,
  HandIcon,
  HistoryIcon,
  ImageIcon,
  LinkIcon,
  MessageSquareIcon,
  PrinterIcon,
  TableIcon,
  Trash2Icon,
  UserIcon,
  UsersIcon,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import {
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

function MenuAction({
  action: { icon: Icon, label, run },
}: {
  action: Action;
}) {
  return (
    <DropdownMenuItem className='min-h-8 pointer-coarse:min-h-11' onClick={run}>
      <Icon strokeWidth={1.75} />
      {label}
    </DropdownMenuItem>
  );
}

function describeViewStatus({
  ready,
  status,
}: Pick<Snapshot, 'ready' | 'status'>): string {
  switch (status) {
    case 'connecting':
      return 'Connecting…';
    case 'joined':
      return '';
    case 'reconnecting':
      return ready
        ? 'Offline. Showing the last copy.'
        : 'Offline. This document isn’t on this device yet.';
    default:
      return ready
        ? 'Can’t get new changes.'
        : 'Can’t open this document. Check the link.';
  }
}

function describeStatus({
  full,
  ready,
  saved,
  status,
}: Pick<Snapshot, 'full' | 'ready' | 'saved' | 'status'>): string {
  switch (status) {
    case 'connecting':
      return 'Connecting…';
    case 'joined':
      return '';
    case 'reconnecting':
      if (!ready) {
        return 'Offline. This document isn’t on this device yet.';
      }

      return saved
        ? 'Offline. Changes are saved on this device.'
        : 'Offline. Keep this tab open.';
    default:
      if (full) {
        return saved
          ? 'This document is full. New changes stay on this device.'
          : 'This document is full. Copy your changes elsewhere.';
      }

      return saved
        ? 'Can’t sync. Changes are saved on this device.'
        : 'Can’t sync. Copy your changes, then reload.';
  }
}

export default function Document({
  dialog,
  menu,
  onCreate,
  onDialogChange,
  onOpen,
  session: promise,
}: {
  dialog: Dialog | undefined;
  menu: ReactNode;
  onCreate: (initial?: string, cursor?: number) => void;
  onDialogChange: (dialog: Dialog | undefined) => void;
  onOpen: (documentId: string | undefined) => void;
  session: Promise<Session>;
}) {
  const session = use(promise);

  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);

  const {
    alone,
    editedAt,
    following,
    gone,
    greeting,
    participants,
    ready,
    resting,
    title,
    versions,
  } = snapshot;

  const { review, viewing } = session;

  const reviewSnapshot = useSyncExternalStore(
    review.subscribe,
    review.getSnapshot
  );

  const { comments, composing, draft, open, suggestions } = reviewSnapshot;

  const { copy, state: copyState } = useCopyLink();

  const known = useRecents().find(({ id }) => id === session.documentId);

  const [confirmation, setConfirmation] = useState<Confirmation>();

  const [past, setPast] = useState(false);

  const editor = useRef<EditorHandle>(null);

  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmation && !dialog) {
        if (past) {
          setPast(false);
        } else if (composing) {
          review.cancel();
        } else {
          session.follow(undefined);
        }
      }
    };

    window.addEventListener('keydown', listener, { capture: true });

    return () => {
      window.removeEventListener('keydown', listener, { capture: true });
    };
  }, [composing, confirmation, dialog, past, review, session]);

  useEffect(() => {
    if (gone) {
      if (viewing) {
        recents.remove(session.documentId);
      }
    } else if (title) {
      recents.save({ editedAt, id: session.documentId, title });
    }
  }, [editedAt, gone, session, title, viewing]);

  useEffect(
    () => (ready ? enablePrinting(() => session.text.toString()) : undefined),
    [ready, session]
  );

  const pending =
    suggestions.length > 0 || comments.some(({ resolved }) => !resolved);

  const reviewing = !draft && (open ?? pending);

  const followed = participants.find(({ peer }) => peer === following);

  const name = title || (!ready && known?.title) || 'Untitled';

  const accompanied = participants.some(({ self }) => !self);

  const AloneIcon = alone ? UsersIcon : UserIcon;

  const aloneLabel = alone ? 'Show everyone' : 'Just me';

  const aloneHint = alone
    ? 'Show everyone’s cursors'
    : 'Hide everyone else’s cursors';

  const message =
    (viewing ? describeViewStatus(snapshot) : describeStatus(snapshot)) ||
    (draft && 'Suggesting. Others see this when you send it.') ||
    (followed && `Following ${followed.name}`) ||
    (alone && accompanied && 'Just me. Others can still see your changes.') ||
    (viewing ? 'View only' : '');

  const lead = (/\.(?= )/.exec(message)?.index ?? message.length) + 1;

  const self = participants.find(({ self }) => self);

  const dismiss = () => {
    session.dismiss();
  };

  const toggleAlone = () => {
    session.setAlone(!alone);
  };

  const follow = (peer: string | undefined) => {
    session.follow(peer);
  };

  const rename = () => {
    onDialogChange('name');
  };

  const copyLink = () => void copy(location.href);

  const copyViewLink = viewing
    ? undefined
    : () => void copy(fetchViewLink(session.documentId));

  const showHistory = () => {
    setPast(true);
  };

  const forget = async () => {
    await session.erase();
    recents.remove(session.documentId);
  };

  const removals = [
    {
      icon: CircleMinusIcon,
      key: 'remove',
      label: 'Remove from this device',
      run: () => {
        setConfirmation({
          action: 'Remove',
          description:
            snapshot.status === 'joined' || viewing
              ? 'Others keep the document. You’ll need its link to open it again.'
              : 'Changes that haven’t synced will be lost. You’ll need the link to open the document again.',
          run: async () => {
            await forget();
            onOpen(undefined);
          },
          title: 'Remove from this device?',
        });
      },
    },
    ...(viewing
      ? []
      : [
          {
            icon: Trash2Icon,
            key: 'delete',
            label: 'Delete for everyone',
            run: () => {
              setConfirmation({
                action: 'Delete for everyone',
                description:
                  'The document, its history, and its comments are deleted. This can’t be undone.',
                run: async () => {
                  await deleteDocument(session.documentId);
                  await forget();
                  onOpen(undefined);
                },
                title: 'Delete this document?',
              });
            },
          },
        ]),
  ];

  const turnOff = () => {
    setConfirmation({
      action: 'Turn off',
      description:
        'Anyone viewing is disconnected, and view links you’ve shared stop working. You can make a new one afterwards.',
      run: async () => turnOffViewLinks(session.documentId),
      title: 'Turn off view links?',
    });
  };

  const downloadPage = async () => {
    download(
      fileName(name, 'html'),
      'text/html',
      await embedImages(toPage(name, session.text.toString()))
    );
  };

  const exports = [
    {
      icon: FileTextIcon,
      key: 'markdown',
      label: 'Download as Markdown',
      run: () => {
        download(
          fileName(name, 'md'),
          'text/markdown',
          linkImages(session.text.toString())
        );
      },
    },
    {
      icon: FileCodeIcon,
      key: 'html',
      label: 'Download as a web page',
      run: () => void downloadPage(),
    },
    {
      icon: PrinterIcon,
      key: 'print',
      label: 'Print or save as PDF',
      run: () => void printDocument(session.text.toString()),
    },
  ];

  const actions: Action[] = [
    ...participants
      .filter(({ self }) => !self && !alone)
      .flatMap(({ name, peer }) => {
        const followed = peer === following;

        return [
          {
            icon: followed ? EyeOffIcon : EyeIcon,
            key: peer,
            label: `${followed ? 'Stop following' : 'Follow'} ${name}`,
            run: () => {
              follow(followed ? undefined : peer);
            },
          },
          ...(viewing
            ? []
            : [
                {
                  icon: HandIcon,
                  key: `wave-${peer}`,
                  label: `Wave to ${name}`,
                  run: () => {
                    session.greet(peer);
                  },
                },
              ]),
        ];
      }),
    ...(accompanied
      ? [
          {
            icon: AloneIcon,
            key: 'alone',
            label: aloneLabel,
            run: toggleAlone,
          },
        ]
      : []),
    ...(draft || viewing || !title
      ? []
      : [
          {
            icon: MessageSquareIcon,
            key: 'comment',
            label: 'Comment',
            run: () => {
              session.compose();
            },
          },
        ]),
    ...(viewing || !ready
      ? []
      : [
          {
            icon: ImageIcon,
            key: 'image',
            label: 'Add an image',
            run: () => {
              picker.current?.click();
            },
          },
          {
            icon: TableIcon,
            key: 'table',
            label: 'Add a table',
            run: () => {
              editor.current?.addTable();
            },
          },
        ]),
    ...(draft || viewing || !ready
      ? []
      : [
          {
            icon: FilePenIcon,
            key: 'suggest',
            label: 'Suggest an edit',
            run: () => {
              review.suggest();
            },
          },
        ]),
    ...(draft || !ready
      ? []
      : [
          {
            icon: HistoryIcon,
            key: 'history',
            label: 'Show history',
            run: showHistory,
          },
        ]),
    {
      icon: LinkIcon,
      key: 'copy-link',
      label: viewing ? 'Copy link' : 'Copy link to edit',
      run: copyLink,
    },
    ...(copyViewLink
      ? [
          {
            icon: EyeIcon,
            key: 'copy-view-link',
            label: 'Copy link to view',
            run: copyViewLink,
          },
          {
            icon: EyeOffIcon,
            key: 'turn-off-view-links',
            label: 'Turn off view links',
            run: turnOff,
          },
        ]
      : []),
    ...(ready ? [...exports, ...removals] : []),
  ];

  if (gone) {
    const text = viewing ? '' : session.text.toString();

    const leave = async () => {
      await forget();
      onOpen(undefined);
    };

    const keep = async () => {
      await forget();
      onCreate(text, 0);
    };

    return (
      <div className='relative flex min-w-0 flex-1 flex-col'>
        <title>yosegaki</title>
        <div className='absolute top-1.5 left-2'>{menu}</div>
        <Gone
          onCopy={text.trim() ? () => void keep() : undefined}
          onLeave={() => void leave()}
          viewing={viewing}
        />
        <Palette
          actions={[]}
          documentId={session.documentId}
          onCreate={onCreate}
          onOpen={onOpen}
          onOpenChange={(open) => {
            onDialogChange(open ? 'palette' : undefined);
          }}
          onSettings={() => {
            onDialogChange('settings');
          }}
          open={dialog === 'palette'}
        />
      </div>
    );
  }

  return (
    <div className='relative flex min-w-0 flex-1 appear flex-col'>
      <title>{`${name} · yosegaki`}</title>
      <header
        className='flex min-h-14 shrink-0 items-center gap-2 border-b px-2 sm:min-h-13 sm:border-b-0 sm:pr-3 lg:pl-5'
        inert={past}
      >
        {menu}
        <h1 className='truncate font-medium'>{name}</h1>
        <output className='truncate text-caption text-muted-foreground'>
          <span className='appear' key={message}>
            {message.slice(0, lead)}
            <span className='max-sm:hidden'>{message.slice(lead)}</span>
          </span>
        </output>
        <div className='ml-auto flex shrink-0 items-center gap-1 sm:gap-2'>
          <Avatars
            alone={alone}
            following={following}
            greeting={greeting}
            onDismiss={dismiss}
            onFollow={follow}
            onRename={rename}
            onWave={(peer) => {
              session.greet(peer);
            }}
            participants={participants}
            resting={resting}
          />
          <AnimatePresence initial={false}>
            {accompanied && (
              <Reveal axis='width' className='max-sm:hidden'>
                <Button
                  aria-pressed={alone}
                  className='aria-pressed:bg-accent'
                  onClick={toggleAlone}
                  title={aloneHint}
                  variant='ghost'
                >
                  Just me
                </Button>
              </Reveal>
            )}
          </AnimatePresence>
          {!draft && (
            <Button
              aria-label='Comments and suggestions'
              aria-pressed={reviewing}
              className='relative max-sm:size-11'
              disabled={!ready}
              onClick={() => {
                review.setOpen(!reviewing);
              }}
              size='icon'
              title='Comments and suggestions'
              variant='ghost'
            >
              <MessageSquareIcon strokeWidth={1.75} />
              {pending && (
                <span className='absolute top-1.5 right-1.5 size-1.5 rounded-full bg-foreground motion-safe:animate-arrive max-sm:top-3 max-sm:right-3' />
              )}
            </Button>
          )}
          <Button
            aria-label='History'
            className='max-sm:hidden'
            disabled={!ready || draft !== undefined}
            onClick={showHistory}
            size='icon'
            title='History'
            variant='ghost'
          >
            <HistoryIcon strokeWidth={1.75} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label='More'
                  className='max-sm:size-11'
                  disabled={!ready}
                  size='icon'
                  title='More'
                  variant='ghost'
                />
              }
            >
              <EllipsisIcon strokeWidth={1.75} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align='end'
              className='w-56 shadow-popover ring-0'
            >
              {!draft && (
                <DropdownMenuItem
                  className='min-h-8 sm:hidden pointer-coarse:min-h-11'
                  onClick={showHistory}
                >
                  <HistoryIcon strokeWidth={1.75} />
                  Show history
                </DropdownMenuItem>
              )}
              {accompanied && (
                <DropdownMenuItem
                  className='min-h-8 sm:hidden pointer-coarse:min-h-11'
                  onClick={toggleAlone}
                >
                  <AloneIcon strokeWidth={1.75} />
                  {aloneLabel}
                </DropdownMenuItem>
              )}
              {exports.map((action) => (
                <MenuAction action={action} key={action.key} />
              ))}
              <DropdownMenuSeparator />
              {removals.map((action) => (
                <MenuAction action={action} key={action.key} />
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Share
            onCopy={copyLink}
            onCopyView={copyViewLink}
            onTurnOff={turnOff}
            state={copyState}
            variant={composing || draft ? 'outline' : 'default'}
          />
        </div>
      </header>
      <main className='flex min-h-0 flex-1 flex-col' inert={past}>
        <div className='relative flex min-h-0 flex-1'>
          {ready && (
            <Editor
              draft={draft}
              handle={editor}
              picker={picker}
              session={session}
            />
          )}
          {ready && (
            <AnimatePresence initial={false}>
              {reviewing && (
                <Reveal axis='width' className='flex shrink-0'>
                  <ReviewPanel
                    className={cn(open === undefined && 'max-md:hidden')}
                    readOnly={viewing}
                    review={review}
                    snapshot={reviewSnapshot}
                  />
                </Reveal>
              )}
            </AnimatePresence>
          )}
        </div>
        <AnimatePresence initial={false}>
          {draft && (
            <Reveal axis='height' className='shrink-0'>
              <DraftBar draft={draft} review={review} />
            </Reveal>
          )}
        </AnimatePresence>
      </main>
      <AnimatePresence initial={false}>
        {past && ready && (
          <Past
            onClose={() => {
              setPast(false);
            }}
            session={session}
            title={name}
            versions={versions}
          />
        )}
      </AnimatePresence>
      <Palette
        actions={actions}
        documentId={session.documentId}
        onCreate={onCreate}
        onOpen={onOpen}
        onOpenChange={(open) => {
          onDialogChange(open ? 'palette' : undefined);
        }}
        onRename={viewing ? undefined : rename}
        onSettings={() => {
          onDialogChange('settings');
        }}
        open={dialog === 'palette'}
      />
      {confirmation && (
        <ConfirmDialog
          confirmation={confirmation}
          key={confirmation.title}
          onClose={() => {
            setConfirmation(undefined);
          }}
        />
      )}
      {self && (
        <NameDialog
          onOpenChange={(open) => {
            onDialogChange(open ? 'name' : undefined);
          }}
          onSave={(person) => {
            savePerson(person);
            session.setPerson(person);
            onDialogChange(undefined);
          }}
          open={dialog === 'name'}
          person={self}
        />
      )}
    </div>
  );
}
