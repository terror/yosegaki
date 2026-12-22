import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useState } from 'react';

export type Confirmation = {
  action: string;
  description: string;
  run: () => Promise<void>;
  title: string;
};

export function ConfirmDialog({
  confirmation: { action, description, run, title },
  onClose,
}: {
  confirmation: Confirmation;
  onClose: () => void;
}) {
  const [state, setState] = useState<'failed' | 'idle' | 'running'>('idle');

  const confirm = async () => {
    setState('running');

    try {
      await run();
      onClose();
    } catch (error) {
      console.error(error);
      setState('failed');
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open
    >
      <DialogContent className='shadow-popover ring-0'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {state === 'failed' && (
          <p className='text-caption text-destructive' role='alert'>
            That didn’t work. Check your connection and try again.
          </p>
        )}
        <DialogFooter>
          <Button
            className='pointer-coarse:h-11'
            onClick={onClose}
            variant='ghost'
          >
            Cancel
          </Button>
          <Button
            className='pointer-coarse:h-11'
            disabled={state === 'running'}
            onClick={() => void confirm()}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
