import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { CopyState } from '@/hooks/use-copy-link';
import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  LinkIcon,
  type LucideIcon,
  PencilIcon,
} from 'lucide-react';
import type { ComponentProps } from 'react';

type Actions = {
  onCopy: () => void;
  onCopyView: (() => void) | undefined;
  onTurnOff: () => void;
};

const LABELS: Partial<Record<CopyState, string>> = {
  copied: 'Copied',
  failed: 'Copy failed',
};

function Item({
  detail,
  icon: Icon,
  label,
  onClick,
}: {
  detail: string;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <DropdownMenuItem
      aria-description={detail}
      aria-label={label}
      className='min-h-11 items-start'
      onClick={onClick}
    >
      <Icon className='mt-0.5' strokeWidth={1.75} />
      <span className='flex flex-col'>
        {label}
        <span className='text-caption text-muted-foreground'>{detail}</span>
      </span>
    </DropdownMenuItem>
  );
}

function ShareButton({
  children,
  onCopy,
  onCopyView,
  onTurnOff,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick' | 'onCopy'> & Actions) {
  if (!onCopyView) {
    return (
      <Button {...props} onClick={onCopy}>
        {children}
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button {...props} />}>
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-72 shadow-popover ring-0'>
        <Item
          detail='Anyone with it can make changes'
          icon={PencilIcon}
          label='Copy link to edit'
          onClick={onCopy}
        />
        <Item
          detail='Includes comments and history'
          icon={EyeIcon}
          label='Copy link to view'
          onClick={onCopyView}
        />
        <Item
          detail='Links you’ve shared stop working'
          icon={EyeOffIcon}
          label='Turn off view links'
          onClick={onTurnOff}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Share({
  state,
  variant,
  ...actions
}: Actions & {
  state: CopyState;
  variant: 'default' | 'outline';
}) {
  const label = LABELS[state] ?? (actions.onCopyView ? 'Share' : 'Copy link');

  return (
    <>
      <ShareButton {...actions} className='max-sm:hidden' variant={variant}>
        {label}
      </ShareButton>
      <ShareButton
        {...actions}
        aria-label={label}
        className='size-11 sm:hidden'
        size='icon'
        variant='ghost'
      >
        {state === 'copied' ? (
          <CheckIcon strokeWidth={1.75} />
        ) : (
          <LinkIcon strokeWidth={1.75} />
        )}
      </ShareButton>
    </>
  );
}
