import { Home } from '@/components/home';
import { Mark } from '@/components/mark';
import { Motion } from '@/components/motion';
import { ResizeHandle } from '@/components/resize-handle';
import { Reveal } from '@/components/reveal';
import { SettingsDialog } from '@/components/settings-dialog';
import { Sidebar } from '@/components/sidebar';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useDialog } from '@/hooks/use-dialog';
import { usePeople } from '@/hooks/use-people';
import { useRecents } from '@/hooks/use-recents';
import { useVisualViewport } from '@/hooks/use-visual-viewport';
import { isViewOnly } from '@/lib/document-id';
import type { Navigation } from '@/lib/navigation';
import { sidebarWidth } from '@/lib/sidebar-width';
import { readStorage, writeStorage } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { MenuIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { lazy, Suspense, useState, useSyncExternalStore } from 'react';

const Document = lazy(() => import('@/components/document'));

const MAX_WATCHED = 30;

const SIDEBAR_KEY = 'sidebar-hidden';

const WIDTH_KEY = 'sidebar-width';

function Loading() {
  return (
    <main className='flex flex-1 animate-in items-center justify-center delay-200 fill-mode-backwards fade-in'>
      <Mark className='size-10' />
      <h1 className='sr-only'>yosegaki</h1>
    </main>
  );
}

export default function App({ navigation }: { navigation: Navigation }) {
  const { documentId, session } = useSyncExternalStore(
    navigation.subscribe,
    navigation.getSnapshot
  );

  const documents = useRecents();

  const people = usePeople(documents.slice(0, MAX_WATCHED).map(({ id }) => id));

  const [dialog, setDialog] = useDialog();

  const [hidden, setHidden] = useState(() => readStorage(SIDEBAR_KEY) === true);

  const [sheet, setSheet] = useState(false);

  const [width, setWidth] = useState(() =>
    sidebarWidth(readStorage(WIDTH_KEY))
  );

  useVisualViewport();

  const hide = (hidden: boolean) => {
    setHidden(hidden);
    writeStorage(SIDEBAR_KEY, hidden);
  };

  const resize = (value: number) => {
    const width = sidebarWidth(value);

    setWidth(width);
    writeStorage(WIDTH_KEY, width);
  };

  const create = (initial?: string, cursor?: number) => {
    setSheet(false);
    navigation.create(initial, cursor);
  };

  const open = (documentId: string | undefined) => {
    setSheet(false);
    navigation.open(documentId);
  };

  const sidebar = {
    documentId,
    documents,
    onCreate: () => {
      create();
    },
    onOpen: open,
    onSearch: () => {
      setSheet(false);
      setDialog('palette');
    },
    onSettings: () => {
      setSheet(false);
      setDialog('settings');
    },
    people,
  };

  const view = {
    dialog,
    menu: (
      <Button
        aria-label='Documents'
        className={cn('max-sm:size-11', !hidden && 'lg:hidden')}
        onClick={() => {
          if (matchMedia('(min-width: 64rem)').matches) {
            hide(false);
          } else {
            setSheet(true);
          }
        }}
        size='icon'
        title='Documents'
        variant='ghost'
      >
        <MenuIcon strokeWidth={1.75} />
      </Button>
    ),
    onCreate: create,
    onDialogChange: setDialog,
    onOpen: open,
  };

  return (
    <Motion>
      <div className='fixed inset-x-0 top-(--viewport-top,0px) flex h-(--viewport-height,100dvh)'>
        <AnimatePresence initial={false}>
          {!hidden && (
            <Reveal
              axis='width'
              className='flex shrink-0 justify-end max-lg:hidden'
            >
              <Sidebar
                {...sidebar}
                className='border-r'
                onHide={() => {
                  hide(true);
                }}
                width={width}
              />
              <ResizeHandle onResize={resize} width={width} />
            </Reveal>
          )}
        </AnimatePresence>
        <Sheet onOpenChange={setSheet} open={sheet}>
          <SheetContent
            className='shadow-popover data-[side=left]:w-72 data-[side=left]:border-r-0'
            showCloseButton={false}
            side='left'
          >
            <SheetTitle className='sr-only'>Documents</SheetTitle>
            <Sidebar
              {...sidebar}
              className='h-full w-full'
              onHide={() => {
                setSheet(false);
              }}
            />
          </SheetContent>
        </Sheet>
        <SettingsDialog
          onOpenChange={(open) => {
            setDialog(open ? 'settings' : undefined);
          }}
          onRename={
            documentId !== undefined && isViewOnly(documentId)
              ? undefined
              : () => {
                  setDialog('name');
                }
          }
          open={dialog === 'settings'}
        />
        {session ? (
          <Suspense fallback={<Loading />}>
            <Document {...view} key={documentId} session={session} />
          </Suspense>
        ) : (
          <Home {...view} documents={documents} people={people} />
        )}
      </div>
    </Motion>
  );
}
