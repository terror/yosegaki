import { hasCommandModifier } from '@/lib/shortcuts';
import { useEffect, useState } from 'react';

export type Dialog = 'name' | 'palette';

export function useDialog() {
  const [dialog, setDialog] = useState<Dialog>();

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === 'k' &&
        hasCommandModifier(event) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();

        setDialog((dialog) => (dialog === 'palette' ? undefined : 'palette'));
      }
    };

    window.addEventListener('keydown', listener, { capture: true });

    return () => {
      window.removeEventListener('keydown', listener, { capture: true });
    };
  }, []);

  return [dialog, setDialog] as const;
}
