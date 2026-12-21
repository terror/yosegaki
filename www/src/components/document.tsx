import { Avatars } from '@/components/avatars';
import { CopyLink } from '@/components/copy-link';
import { Editor } from '@/components/editor';
import { Mark } from '@/components/mark';
import type { Session, Snapshot } from '@/lib/session';
import { use, useSyncExternalStore } from 'react';

const STATUS: Record<Snapshot['status'], string> = {
  connecting: 'Connecting…',
  disconnected: 'Disconnected. Copy your changes, then reload.',
  error: 'Can’t sync. Copy your changes, then reload.',
  joined: '',
  reconnecting: 'Reconnecting… Keep this tab open.',
};

export default function Document({
  session: promise,
}: {
  session: Promise<Session>;
}) {
  const session = use(promise);

  const { participants, ready, status, title } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot
  );

  const name = title || 'Untitled';

  return (
    <div className='flex h-dvh flex-col'>
      <title>{`${name} · yosegaki`}</title>
      <header className='flex min-h-13 items-center gap-2 pr-3 pl-5'>
        <Mark className='size-5 shrink-0' />
        <h1 className='truncate font-medium'>{name}</h1>
        <output className='truncate text-caption text-muted-foreground'>
          {STATUS[status]}
        </output>
        <div className='ml-auto flex shrink-0 items-center gap-3'>
          <Avatars participants={participants} />
          <CopyLink />
        </div>
      </header>
      <main className='flex min-h-0 flex-1 flex-col'>
        {ready && <Editor session={session} />}
      </main>
    </div>
  );
}
