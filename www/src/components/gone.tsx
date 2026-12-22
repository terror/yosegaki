import { Button } from '@/components/ui/button';

export function Gone({
  onCopy,
  onLeave,
  viewing,
}: {
  onCopy: (() => void) | undefined;
  onLeave: () => void;
  viewing: boolean;
}) {
  return (
    <main className='flex flex-1 flex-col items-center justify-center gap-6 px-6 pb-24 text-center'>
      <div className='flex max-w-100 flex-col gap-2'>
        <h2 className='text-heading'>
          {viewing ? 'This link no longer works' : 'This document was deleted'}
        </h2>
        <p className='text-muted-foreground'>
          {viewing
            ? 'Someone turned it off or deleted the document.'
            : onCopy
              ? 'It’s gone for everyone, but you can keep your copy as a new document.'
              : 'It’s gone for everyone.'}
        </p>
      </div>
      <div className='flex gap-2'>
        <Button
          className='pointer-coarse:h-11'
          onClick={onLeave}
          variant={onCopy ? 'ghost' : 'default'}
        >
          {onCopy ? 'Remove from this device' : 'Go home'}
        </Button>
        {onCopy && (
          <Button className='pointer-coarse:h-11' onClick={onCopy}>
            Keep a copy
          </Button>
        )}
      </div>
    </main>
  );
}
