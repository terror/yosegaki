import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { useRecents } from '@/hooks/use-recents';
import { useTheme } from '@/hooks/use-theme';
import { documentIcon } from '@/lib/document-icon';
import { setTheme } from '@/lib/theme';
import {
  FileUpIcon,
  HomeIcon,
  type LucideIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
} from 'lucide-react';

export type Action = {
  icon: LucideIcon;
  key: string;
  label: string;
  run: () => void;
};

export function Palette({
  actions,
  documentId,
  onCreate,
  onImport,
  onOpen,
  onOpenChange,
  onRename,
  onSettings,
  open,
}: {
  actions: Action[];
  documentId: string | undefined;
  onCreate: () => void;
  onImport?: () => void;
  onOpen: (documentId: string | undefined) => void;
  onOpenChange: (open: boolean) => void;
  onRename?: () => void;
  onSettings: () => void;
  open: boolean;
}) {
  const recents = useRecents();

  const { chosen, current } = useTheme();

  const opposite = current === 'dark' ? 'light' : 'dark';

  const documents: Action[] = [
    {
      icon: PlusIcon,
      key: 'new-document',
      label: 'New document',
      run: () => {
        onCreate();
      },
    },
    ...(onImport
      ? [
          {
            icon: FileUpIcon,
            key: 'import',
            label: 'Open a Markdown file',
            run: onImport,
          },
        ]
      : []),
    ...(documentId === undefined
      ? []
      : [
          {
            icon: HomeIcon,
            key: 'home',
            label: 'Go home',
            run: () => {
              onOpen(undefined);
            },
          },
        ]),
    ...recents
      .filter(({ id }) => id !== documentId)
      .map(({ id, title }) => ({
        icon: documentIcon(id),
        key: id,
        label: title,
        run: () => {
          onOpen(id);
        },
      })),
  ];

  const settings: Action[] = [
    {
      icon: SettingsIcon,
      key: 'settings',
      label: 'Open settings',
      run: onSettings,
    },
    ...(onRename
      ? [
          {
            icon: UserIcon,
            key: 'rename',
            label: 'Change your name or animal',
            run: onRename,
          },
        ]
      : []),
    {
      icon: opposite === 'dark' ? MoonIcon : SunIcon,
      key: 'theme',
      label: `Switch to ${opposite}`,
      run: () => {
        setTheme(opposite);
      },
    },
    ...(chosen
      ? [
          {
            icon: MonitorIcon,
            key: 'system-theme',
            label: 'Match system theme',
            run: () => {
              setTheme(undefined);
            },
          },
        ]
      : []),
  ];

  const groups = [
    { actions, heading: 'This document' },
    { actions: documents, heading: 'Documents' },
    { actions: settings, heading: 'Settings' },
  ].filter(({ actions }) => actions.length > 0);

  return (
    <CommandDialog
      className='top-[12dvh] shadow-popover ring-0 sm:max-w-150'
      description='Search or run a command'
      onOpenChange={onOpenChange}
      open={open}
      title='Commands'
    >
      <Command loop>
        <CommandInput placeholder='Search or run a command' />
        <CommandList className='max-h-[min(24rem,50dvh)]'>
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {groups.map(({ actions, heading }) => (
            <CommandGroup heading={heading} key={heading}>
              {actions.map(({ icon: Icon, key, label, run }) => (
                <CommandItem
                  className='min-h-10 pointer-coarse:min-h-11'
                  key={key}
                  keywords={[label]}
                  onSelect={() => {
                    onOpenChange(false);
                    run();
                  }}
                  value={`${heading} ${key}`}
                >
                  <Icon strokeWidth={1.75} />
                  <span className='truncate'>{label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
