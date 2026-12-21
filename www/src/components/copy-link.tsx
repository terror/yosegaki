import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';

const LABELS = {
  copied: 'Copied',
  failed: 'Copy failed',
  idle: 'Copy link',
};

export function CopyLink() {
  const [state, setState] = useState<keyof typeof LABELS>('idle');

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

  return <Button onClick={() => void copy()}>{LABELS[state]}</Button>;
}
