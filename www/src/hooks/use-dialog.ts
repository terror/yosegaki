import { hasCommandModifier } from '@/lib/shortcuts';
import { useEffect, useState } from 'react';

export type Dialog = 'name' | 'palette' | 'settings';

const SHORTCUTS: Record<string, Dialog | undefined> = {
  ',': 'settings',
  k: 'palette',
};

export function useDialog() {
  const [dialog, setDialog] = useState<Dialog>();

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      const next = SHORTCUTS[event.key.toLowerCase()];

      if (
        next &&
        hasCommandModifier(event) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();

        setDialog((dialog) => (dialog === next ? undefined : next));
      }
    };

    window.addEventListener('keydown', listener, { capture: true });

    return () => {
      window.removeEventListener('keydown', listener, { capture: true });
    };
  }, []);

  return [dialog, setDialog] as const;
}
