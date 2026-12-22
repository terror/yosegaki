import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { TableControls, Target } from '@/lib/table-controls';
import {
  addColumn,
  addRow,
  alignColumn,
  deleteColumn,
  deleteRow,
  deleteTable,
  moveColumn,
  moveRow,
} from '@/lib/table-editing';
import { cn } from '@/lib/utils';
import type { Command, EditorView } from '@codemirror/view';
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  ArrowDownIcon,
  ArrowDownToLineIcon,
  ArrowLeftIcon,
  ArrowLeftToLineIcon,
  ArrowRightIcon,
  ArrowRightToLineIcon,
  ArrowUpIcon,
  ArrowUpToLineIcon,
  GripHorizontalIcon,
  GripVerticalIcon,
  type LucideIcon,
  Trash2Icon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

type Item = {
  command: Command;
  disabled?: boolean;
  icon: LucideIcon;
  label: string;
};

function Handle({
  className,
  groups,
  icon: Icon,
  label,
  style,
  view,
}: {
  className: string;
  groups: Item[][];
  icon: LucideIcon;
  label: string;
  style: CSSProperties;
  view: EditorView;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          'absolute flex appear cursor-pointer items-center justify-center rounded-sm bg-muted text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-foreground aria-expanded:text-background pointer-coarse:after:-inset-3.5',
          className
        )}
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        style={style}
        title={label}
      >
        <Icon className='size-3' strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align='start'
        className='w-52 shadow-popover ring-0'
        finalFocus={() => view.contentDOM}
      >
        {groups.map((items, index) => (
          <div key={items[0].label}>
            {index > 0 && <DropdownMenuSeparator />}
            {items.map(({ command, disabled, icon: Icon, label }) => (
              <DropdownMenuItem
                className='min-h-8 pointer-coarse:min-h-11'
                disabled={disabled}
                key={label}
                onClick={() => {
                  command(view);
                }}
              >
                <Icon strokeWidth={1.75} />
                {label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function rowItems({ row, rows }: Target): Item[][] {
  return [
    [
      {
        command: addRow('before'),
        disabled: row === 0,
        icon: ArrowUpToLineIcon,
        label: 'Add a row above',
      },
      {
        command: addRow('after'),
        icon: ArrowDownToLineIcon,
        label: 'Add a row below',
      },
    ],
    [
      {
        command: moveRow('before'),
        disabled: row < 2,
        icon: ArrowUpIcon,
        label: 'Move up',
      },
      {
        command: moveRow('after'),
        disabled: row === 0 || row === rows - 1,
        icon: ArrowDownIcon,
        label: 'Move down',
      },
    ],
    [
      {
        command: deleteRow,
        disabled: row === 0,
        icon: Trash2Icon,
        label: 'Delete row',
      },
      { command: deleteTable, icon: Trash2Icon, label: 'Delete table' },
    ],
  ];
}

function columnItems({ alignment, column, columns }: Target): Item[][] {
  return [
    [
      {
        command: addColumn('before'),
        icon: ArrowLeftToLineIcon,
        label: 'Add a column before',
      },
      {
        command: addColumn('after'),
        icon: ArrowRightToLineIcon,
        label: 'Add a column after',
      },
    ],
    [
      {
        command: moveColumn('before'),
        disabled: column === 0,
        icon: ArrowLeftIcon,
        label: 'Move left',
      },
      {
        command: moveColumn('after'),
        disabled: column === columns - 1,
        icon: ArrowRightIcon,
        label: 'Move right',
      },
    ],
    [
      {
        command: alignColumn(undefined),
        disabled: alignment === undefined || alignment === 'left',
        icon: AlignLeftIcon,
        label: 'Align left',
      },
      {
        command: alignColumn('center'),
        disabled: alignment === 'center',
        icon: AlignCenterIcon,
        label: 'Align center',
      },
      {
        command: alignColumn('right'),
        disabled: alignment === 'right',
        icon: AlignRightIcon,
        label: 'Align right',
      },
    ],
    [
      { command: deleteColumn, icon: Trash2Icon, label: 'Delete column' },
      { command: deleteTable, icon: Trash2Icon, label: 'Delete table' },
    ],
  ];
}

export function TableHandles({ controls }: { controls: TableControls }) {
  const { target } = useSyncExternalStore(
    controls.subscribe,
    controls.getSnapshot
  );

  if (!target) {
    return null;
  }

  const { columnBox, host, rowBox, tableBox, view } = target;

  return createPortal(
    <>
      <Handle
        className='h-6 w-4'
        groups={rowItems(target)}
        icon={GripVerticalIcon}
        label='Row options'
        style={{
          left: tableBox.left - 18,
          top: rowBox.top + rowBox.height / 2 - 12,
        }}
        view={view}
      />
      <Handle
        className='h-4 w-6'
        groups={columnItems(target)}
        icon={GripHorizontalIcon}
        label='Column options'
        style={{
          left: columnBox.left + columnBox.width / 2 - 12,
          top: tableBox.top - 18,
        }}
        view={view}
      />
    </>,
    host
  );
}
