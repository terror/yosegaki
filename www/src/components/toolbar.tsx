import { Button } from '@/components/ui/button';
import {
  toggleBold,
  toggleChecklist,
  toggleHeading,
  toggleItalic,
  toggleList,
} from '@/lib/format';
import type { Command } from '@codemirror/view';
import {
  BoldIcon,
  HeadingIcon,
  ItalicIcon,
  ListChecksIcon,
  ListIcon,
  MessageSquareIcon,
} from 'lucide-react';

const ITEMS = [
  { command: toggleHeading, icon: HeadingIcon, label: 'Heading' },
  { command: toggleBold, icon: BoldIcon, label: 'Bold' },
  { command: toggleItalic, icon: ItalicIcon, label: 'Italic' },
  { command: toggleList, icon: ListIcon, label: 'List' },
  { command: toggleChecklist, icon: ListChecksIcon, label: 'Checklist' },
];

export function Toolbar({
  onComment,
  onRun,
}: {
  onComment: (() => void) | undefined;
  onRun: (command: Command) => void;
}) {
  return (
    <div
      aria-label='Formatting'
      className='flex shrink-0 justify-between border-t px-3 py-1 sm:hidden'
      role='toolbar'
    >
      {ITEMS.map(({ command, icon: Icon, label }) => (
        <Button
          aria-label={label}
          className='size-11'
          key={label}
          onClick={() => {
            onRun(command);
          }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          size='icon'
          variant='ghost'
        >
          <Icon strokeWidth={1.75} />
        </Button>
      ))}
      {onComment && (
        <Button
          aria-label='Comment'
          className='size-11'
          onClick={onComment}
          size='icon'
          variant='ghost'
        >
          <MessageSquareIcon strokeWidth={1.75} />
        </Button>
      )}
    </div>
  );
}
