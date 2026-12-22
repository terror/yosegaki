import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Draft } from '@/lib/draft';
import type { Review } from '@/lib/review';
import { useEffect, useState, useSyncExternalStore } from 'react';

export function DraftBar({ draft, review }: { draft: Draft; review: Review }) {
  const { hunks } = useSyncExternalStore(draft.subscribe, draft.getSnapshot);

  const [note, setNote] = useState('');

  const changed = hunks.length > 0;

  useEffect(() => {
    if (!changed) {
      return undefined;
    }

    const listener = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    window.addEventListener('beforeunload', listener);

    return () => {
      window.removeEventListener('beforeunload', listener);
    };
  }, [changed]);

  return (
    <form
      aria-label='Suggestion'
      className='flex shrink-0 flex-wrap items-center gap-2 border-t px-3 py-2 sm:px-5'
      onSubmit={(event) => {
        event.preventDefault();
        review.submit(note.trim());
      }}
    >
      <Input
        aria-label='Note'
        className='min-w-60 flex-1 max-sm:basis-full pointer-coarse:h-11'
        onChange={(event) => {
          setNote(event.target.value);
        }}
        placeholder='Say why (optional)'
        value={note}
      />
      <Button
        className='max-sm:ml-auto pointer-coarse:h-11'
        onClick={() => {
          review.discard();
        }}
        variant='ghost'
      >
        Discard
      </Button>
      <Button className='pointer-coarse:h-11' disabled={!changed} type='submit'>
        Send suggestion
      </Button>
    </form>
  );
}
