import { Avatars } from '@/components/avatars';
import { DraftBar } from '@/components/draft-bar';
import { Editor } from '@/components/editor';
import { Mark } from '@/components/mark';
import { NameDialog } from '@/components/name-dialog';
import { Palette } from '@/components/palette';
import { Past } from '@/components/past';
import { ReviewPanel } from '@/components/review-panel';
import { Button } from '@/components/ui/button';
import { type CopyState, useCopyLink } from '@/hooks/use-copy-link';
import { useVisualViewport } from '@/hooks/use-visual-viewport';
import { documentPath } from '@/lib/document-id';
import { hasCommandModifier, paletteShortcut } from '@/lib/links';
import { savePerson } from '@/lib/person';
import { loadRecents, saveRecent } from '@/lib/recents';
import type { Session, Snapshot } from '@/lib/session';
import { cn } from '@/lib/utils';
import {
  CheckIcon,
  HistoryIcon,
  LinkIcon,
  MenuIcon,
  MessageSquareIcon,
  SearchIcon,
} from 'lucide-react';
import { use, useEffect, useState, useSyncExternalStore } from 'react';

const COPY_LABELS: Record<CopyState, string> = {
  copied: 'Copied',
  failed: 'Copy failed',
  idle: 'Copy link',
};

function describeStatus({
  ready,
  saved,
  status,
}: Pick<Snapshot, 'ready' | 'saved' | 'status'>): string {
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
      return saved
        ? 'Can’t sync. Changes are saved on this device.'
        : 'Can’t sync. Copy your changes, then reload.';
  }
}

export default function Document({
  session: promise,
}: {
  session: Promise<Session>;
}) {
  const session = use(promise);

  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);

  const { following, participants, ready, title, versions } = snapshot;

  const { review } = session;

  const reviewSnapshot = useSyncExternalStore(
    review.subscribe,
    review.getSnapshot
  );

  const { comments, composing, draft, open, suggestions } = reviewSnapshot;

  const { copy, state: copyState } = useCopyLink();

  const [dialog, setDialog] = useState<'name' | 'palette'>();

  const [past, setPast] = useState(false);

  useVisualViewport();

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

      if (
        event.key.toLowerCase() === 'k' &&
        hasCommandModifier(event) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();

        setDialog((dialog) => (dialog === 'palette' ? undefined : 'palette'));
      }
    };

    window.addEventListener('keydown', listener, { capture: true });

    return () => {
      window.removeEventListener('keydown', listener, { capture: true });
    };
  }, [composing, dialog, past, review, session]);

  useEffect(() => {
    if (title) {
      saveRecent({ id: session.documentId, title });
    }
  }, [session, title]);

  const pending =
    suggestions.length > 0 || comments.some(({ resolved }) => !resolved);

  const reviewing = !draft && (open ?? pending);

  const followed = participants.find(({ peer }) => peer === following);

  const name = title || 'Untitled';

  const self = participants.find(({ self }) => self);

  const follow = (peer: string | undefined) => {
    session.follow(peer);
  };

  const openPalette = () => {
    setDialog('palette');
  };

  const rename = () => {
    setDialog('name');
  };

  const showHistory = () => {
    setPast(true);
  };

  return (
    <div className='fixed inset-x-0 top-(--viewport-top,0px) flex h-(--viewport-height,100dvh) flex-col'>
      <title>{`${name} · yosegaki`}</title>
      <header
        className='flex min-h-14 shrink-0 items-center gap-2 border-b px-2 sm:min-h-13 sm:border-b-0 sm:pr-3 sm:pl-5'
        inert={past}
      >
        <Button
          aria-label='Commands'
          className='size-11 sm:hidden'
          onClick={openPalette}
          size='icon'
          variant='ghost'
        >
          <MenuIcon strokeWidth={1.75} />
        </Button>
        <Mark className='size-5 shrink-0 max-sm:hidden' />
        <h1 className='truncate font-medium'>{name}</h1>
        <output className='truncate text-caption text-muted-foreground'>
          {describeStatus(snapshot) ||
            (draft && 'Suggesting. Others see this when you send it.') ||
            (followed && `Following ${followed.name}`)}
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
          <Button
            aria-label='Commands'
            className='max-sm:hidden'
            onClick={openPalette}
            size='icon'
            title={`Commands (${paletteShortcut})`}
            variant='ghost'
          >
            <SearchIcon strokeWidth={1.75} />
          </Button>
          <Button
            className='max-sm:hidden'
            onClick={() => void copy()}
            variant={composing || draft ? 'outline' : 'default'}
          >
            {COPY_LABELS[copyState]}
          </Button>
          <Button
            aria-label={COPY_LABELS[copyState]}
            className='size-11 sm:hidden'
            onClick={() => void copy()}
            size='icon'
            variant='ghost'
          >
            {copyState === 'copied' ? (
              <CheckIcon strokeWidth={1.75} />
            ) : (
              <LinkIcon strokeWidth={1.75} />
            )}
          </Button>
        </div>
      </header>
      <main className='flex min-h-0 flex-1 flex-col' inert={past}>
        <div className='relative flex min-h-0 flex-1'>
          {ready && <Editor draft={draft} session={session} />}
          {ready && reviewing && (
            <ReviewPanel
              className={cn(open === undefined && 'max-md:hidden')}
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
        following={following}
        onComment={
          draft || !title
            ? undefined
            : () => {
                session.compose();
              }
        }
        onCopyLink={() => void copy()}
        onFollow={follow}
        onOpenChange={(open) => {
          setDialog(open ? 'palette' : undefined);
        }}
        onOpenDocument={(id) => {
          location.assign(id ? documentPath(id) : '/');
        }}
        onRename={rename}
        onShowHistory={showHistory}
        onSuggest={
          draft || !ready
            ? undefined
            : () => {
                review.suggest();
              }
        }
        open={dialog === 'palette'}
        participants={participants}
        recents={
          dialog === 'palette'
            ? loadRecents().filter(({ id }) => id !== session.documentId)
            : []
        }
      />
      {self && (
        <NameDialog
          onOpenChange={(open) => {
            setDialog(open ? 'name' : undefined);
          }}
          onSave={(person) => {
            savePerson(person);
            session.setPerson(person);
            setDialog(undefined);
          }}
          open={dialog === 'name'}
          person={self}
        />
      )}
    </div>
  );
}
