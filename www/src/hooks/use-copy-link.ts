import { useEffect, useState } from 'react';

export type CopyState = 'copied' | 'failed' | 'idle';

export function useCopyLink() {
  const [state, setState] = useState<CopyState>('idle');

  useEffect(() => {
    if (state === 'idle') {
      return undefined;
    }

    const timeout = setTimeout(() => {
      setState('idle');
    }, 2000);

    return () => {
      clearTimeout(timeout);
    };
  }, [state]);

  const copy = async (link: Promise<string> | string) => {
    try {
      if (typeof link === 'string') {
        await navigator.clipboard.writeText(link);
      } else {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': link.then(
              (link) => new Blob([link], { type: 'text/plain' })
            ),
          }),
        ]);
      }

      setState('copied');
    } catch {
      setState('failed');
    }
  };

  return { copy, state };
}
