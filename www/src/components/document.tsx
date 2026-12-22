import { Avatars } from '@/components/avatars';
import { DraftBar } from '@/components/draft-bar';
import { Editor } from '@/components/editor';
import { NameDialog } from '@/components/name-dialog';
import { type Action, Palette } from '@/components/palette';
import { Past } from '@/components/past';
import { ReviewPanel } from '@/components/review-panel';
import { Share } from '@/components/share';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCopyLink } from '@/hooks/use-copy-link';
import type { Dialog } from '@/hooks/use-dialog';
import { useRecents } from '@/hooks/use-recents';
import { download, fileName, toPage } from '@/lib/export';
import { embedImages, linkImages } from '@/lib/images';
import { savePerson } from '@/lib/person';
import { enablePrinting, printDocument } from '@/lib/print';
import { recents } from '@/lib/recents';
import type { Session, Snapshot } from '@/lib/session';
import { cn } from '@/lib/utils';
import { fetchViewLink } from '@/lib/view-link';
import {
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FileCodeIcon,
  FilePenIcon,
  FileTextIcon,
  HistoryIcon,
  ImageIcon,
  LinkIcon,
  MessageSquareIcon,
  PrinterIcon,
} from 'lucide-react';
import {
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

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
  onCreate: () => void;
  onDialogChange: (dialog: Dialog | undefined) => void;
  onOpen: (documentId: string | undefined) => void;
  session: Promise<Session>;
}) {
  const session = use(promise);

  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);

  const { editedAt, following, participants, ready, title, versions } =
    snapshot;

  const { review, viewing } = session;

  const reviewSnapshot = useSyncExternalStore(
    review.subscribe,
    review.getSnapshot
  );

  const { comments, composing, draft, open, suggestions } = reviewSnapshot;

  const { copy, state: copyState } = useCopyLink();

  const known = useRecents().find(({ id }) => id === session.documentId);

  const [past, setPast] = useState(false);

  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !dialog) {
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
  }, [composing, dialog, past, review, session]);

  useEffect(() => {
    if (title) {
      recents.save({ editedAt, id: session.documentId, title });
    }
  }, [editedAt, session, title]);

  useEffect(
    () => (ready ? enablePrinting(() => session.text.toString()) : undefined),
    [ready, session]
  );

  const pending =
    suggestions.length > 0 || comments.some(({ resolved }) => !resolved);

  const reviewing = !draft && (open ?? pending);

  const followed = participants.find(({ peer }) => peer === following);

  const name = title || (!ready && known?.title) || 'Untitled';

  const self = participants.find(({ self }) => self);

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
      .filter(({ self }) => !self)
      .map(({ name, peer }) => {
        const followed = peer === following;

        return {
          icon: followed ? EyeOffIcon : EyeIcon,
          key: peer,
          label: `${followed ? 'Stop following' : 'Follow'} ${name}`,
          run: () => {
            follow(followed ? undefined : peer);
          },
        };
      }),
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
        ]
      : []),
    ...(ready ? exports : []),
  ];

  return (
    <div className='relative flex min-w-0 flex-1 flex-col'>
      <title>{`${name} · yosegaki`}</title>
      <header
        className='flex min-h-14 shrink-0 items-center gap-2 border-b px-2 sm:min-h-13 sm:border-b-0 sm:pr-3 lg:pl-5'
        inert={past}
      >
        {menu}
        <h1 className='truncate font-medium'>{name}</h1>
        <output className='truncate text-caption text-muted-foreground'>
          {(viewing
            ? describeViewStatus(snapshot)
            : describeStatus(snapshot)) ||
            (draft && 'Suggesting. Others see this when you send it.') ||
            (followed && `Following ${followed.name}`) ||
            (viewing && 'View only')}
        </output>
        <div className='ml-auto flex shrink-0 items-center gap-1 sm:gap-2'>
          <Avatars
            following={following}
            onFollow={follow}
            onRename={rename}
            participants={participants}
          />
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
                <span className='absolute top-1.5 right-1.5 size-1.5 rounded-full bg-foreground max-sm:top-3 max-sm:right-3' />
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
                  aria-label='Download'
                  className='max-sm:hidden'
                  disabled={!ready}
                  size='icon'
                  title='Download'
                  variant='ghost'
                />
              }
            >
              <DownloadIcon strokeWidth={1.75} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align='end'
              className='w-56 shadow-popover ring-0'
            >
              {exports.map(({ icon: Icon, key, label, run }) => (
                <DropdownMenuItem
                  className='min-h-8 pointer-coarse:min-h-11'
                  key={key}
                  onClick={run}
                >
                  <Icon strokeWidth={1.75} />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Share
            onCopy={copyLink}
            onCopyView={copyViewLink}
            state={copyState}
            variant={composing || draft ? 'outline' : 'default'}
          />
        </div>
      </header>
      <main className='flex min-h-0 flex-1 flex-col' inert={past}>
        <div className='relative flex min-h-0 flex-1'>
          {ready && <Editor draft={draft} picker={picker} session={session} />}
          {ready && reviewing && (
            <ReviewPanel
              className={cn(open === undefined && 'max-md:hidden')}
              readOnly={viewing}
              review={review}
              snapshot={reviewSnapshot}
            />
          )}
        </div>
        {draft && <DraftBar draft={draft} review={review} />}
      </main>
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
      <Palette
        actions={actions}
        documentId={session.documentId}
        onCreate={onCreate}
        onOpen={onOpen}
        onOpenChange={(open) => {
          onDialogChange(open ? 'palette' : undefined);
        }}
        onRename={viewing ? undefined : rename}
        open={dialog === 'palette'}
      />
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
