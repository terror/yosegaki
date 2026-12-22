import { recents } from '@/lib/recents';
import { useSyncExternalStore } from 'react';

export function useRecents() {
  return useSyncExternalStore(recents.subscribe, recents.getSnapshot).documents;
}
