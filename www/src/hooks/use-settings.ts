import { settings } from '@/lib/settings';
import { useSyncExternalStore } from 'react';

export function useSettings() {
  return useSyncExternalStore(settings.subscribe, settings.getSnapshot);
}
