import { parseDocumentId, documentPath } from '@/lib/document-id';
import { readStorage, writeStorage } from '@/lib/storage';

const MAX_RECENTS = 20;

const STORAGE_KEY = 'recents';

export type Recent = {
  id: string;
  title: string;
};

function isRecent(value: unknown): value is Recent {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'title' in value &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    parseDocumentId(documentPath(value.id)) === value.id
  );
}

export function loadRecents(): Recent[] {
  const recents = readStorage(STORAGE_KEY);

  return Array.isArray(recents) ? recents.filter(isRecent) : [];
}

export function saveRecent({ id, title }: Recent): void {
  const others = loadRecents().filter((recent) => recent.id !== id);

  writeStorage(STORAGE_KEY, [{ id, title }, ...others].slice(0, MAX_RECENTS));
}
