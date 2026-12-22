import { Button } from '@/components/ui/button';
import {
  toggleBold,
  toggleChecklist,
  toggleHeading,
  toggleItalic,
  toggleList,
} from '@/lib/format';
import { insertTable } from '@/lib/table-editing';
import type { Command } from '@codemirror/view';
import {
  BoldIcon,
  HeadingIcon,
  ImageIcon,
  ItalicIcon,
  ListChecksIcon,
  ListIcon,
  MessageSquareIcon,
  TableIcon,
} from 'lucide-react';

const ITEMS = [
  { command: toggleHeading, icon: HeadingIcon, label: 'Heading' },
  { command: toggleBold, icon: BoldIcon, label: 'Bold' },
  { command: toggleItalic, icon: ItalicIcon, label: 'Italic' },
  { command: toggleList, icon: ListIcon, label: 'List' },
  { command: toggleChecklist, icon: ListChecksIcon, label: 'Checklist' },
  { command: insertTable, icon: TableIcon, label: 'Table' },
];

export function Toolbar({
  onComment,
  onImage,
  onRun,
}: {
  onComment: (() => void) | undefined;
  onImage: () => void;
  onRun: (command: Command) => void;
}) {
  return (
    <div
      aria-label='Formatting'
      className='flex shrink-0 justify-between overflow-x-auto border-t px-1 py-1 sm:hidden'
      role='toolbar'
    >
      {ITEMS.map(({ command, icon: Icon, label }) => (
        <Button
          aria-label={label}
          className='h-11 min-w-10 flex-1'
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
      <Button
        aria-label='Add an image'
        className='h-11 min-w-10 flex-1'
        onClick={onImage}
        size='icon'
        variant='ghost'
      >
        <ImageIcon strokeWidth={1.75} />
      </Button>
      {onComment && (
        <Button
          aria-label='Comment'
          className='h-11 min-w-10 flex-1'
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
