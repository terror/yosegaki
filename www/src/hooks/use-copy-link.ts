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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setState('copied');
    } catch {
      setState('failed');
    }
  };

  return { copy, state };
}
