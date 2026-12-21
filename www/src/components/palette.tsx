import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { useTheme } from '@/hooks/use-theme';
import type { Recent } from '@/lib/recents';
import type { Participant } from '@/lib/session';
import { setTheme } from '@/lib/theme';
import {
  EyeIcon,
  EyeOffIcon,
  FileTextIcon,
  FilePenIcon,
  HistoryIcon,
  LinkIcon,
  type LucideIcon,
  MessageSquareIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SunIcon,
  UserIcon,
} from 'lucide-react';

type Action = {
  icon: LucideIcon;
  key: string;
  label: string;
  run: () => void;
};

export function Palette({
  following,
  onComment,
  onCopyLink,
  onFollow,
  onOpenChange,
  onOpenDocument,
  onRename,
  onShowHistory,
  onSuggest,
  open,
  participants,
  recents,
}: {
  following: string | undefined;
  onComment: (() => void) | undefined;
  onCopyLink: () => void;
  onFollow: (peer: string | undefined) => void;
  onOpenChange: (open: boolean) => void;
  onOpenDocument: (id: string | undefined) => void;
  onRename: () => void;
  onShowHistory: () => void;
  onSuggest: (() => void) | undefined;
  open: boolean;
  participants: Participant[];
  recents: Recent[];
}) {
  const { chosen, current } = useTheme();

  const opposite = current === 'dark' ? 'light' : 'dark';

  const actions: Action[] = [
    ...participants
      .filter(({ self }) => !self)
      .map(({ name, peer }) =>
        peer === following
          ? {
              icon: EyeOffIcon,
              key: peer,
              label: `Stop following ${name}`,
              run: () => {
                onFollow(undefined);
              },
            }
          : {
              icon: EyeIcon,
              key: peer,
              label: `Follow ${name}`,
              run: () => {
                onFollow(peer);
              },
            }
      ),
    ...(onComment
      ? [
          {
            icon: MessageSquareIcon,
            key: 'comment',
            label: 'Comment',
            run: onComment,
          },
        ]
      : []),
    ...(onSuggest
      ? [
          {
            icon: FilePenIcon,
            key: 'suggest',
            label: 'Suggest an edit',
            run: onSuggest,
          },
        ]
      : []),
    { icon: LinkIcon, key: 'copy-link', label: 'Copy link', run: onCopyLink },
    {
      icon: HistoryIcon,
      key: 'history',
      label: 'Show history',
      run: onShowHistory,
    },
    {
      icon: UserIcon,
      key: 'rename',
      label: 'Change your name',
      run: onRename,
    },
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

  const documents: Action[] = [
    {
      icon: PlusIcon,
      key: 'new-document',
      label: 'New document',
      run: () => {
        onOpenDocument(undefined);
      },
    },
    ...recents.map(({ id, title }) => ({
      icon: FileTextIcon,
      key: id,
      label: title,
      run: () => {
        onOpenDocument(id);
      },
    })),
  ];

  const groups = { Documents: documents, 'This document': actions };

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
          {(['This document', 'Documents'] as const).map((heading) => (
            <CommandGroup heading={heading} key={heading}>
              {groups[heading].map(({ icon: Icon, key, label, run }) => (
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
