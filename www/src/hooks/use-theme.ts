import { chosenTheme, currentTheme, subscribeTheme } from '@/lib/theme';
import { useSyncExternalStore } from 'react';

export function useTheme() {
  return {
    chosen: useSyncExternalStore(subscribeTheme, chosenTheme),
    current: useSyncExternalStore(subscribeTheme, currentTheme),
  };
}
