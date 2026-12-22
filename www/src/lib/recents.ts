import { documentPath, parseDocumentId } from '@/lib/document-id';
import { readStorage, writeStorage } from '@/lib/storage';
import { Store } from '@/lib/store';

const MAX_RECENTS = 200;

const STORAGE_KEY = 'recents';

export type Recent = {
  editedAt: number;
  id: string;
  title: string;
};

function parseRecent(value: unknown): Recent | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const { editedAt, id, title }: { [K in keyof Recent]?: unknown } = value;

  return typeof id === 'string' &&
    typeof title === 'string' &&
    parseDocumentId(documentPath(id)) === id
    ? { editedAt: typeof editedAt === 'number' ? editedAt : 0, id, title }
    : undefined;
}

function load(): Recent[] {
  const recents = readStorage(STORAGE_KEY);

  return Array.isArray(recents)
    ? recents.flatMap((recent) => parseRecent(recent) ?? [])
    : [];
}

export class Recents extends Store<{ documents: Recent[] }> {
  constructor() {
    super({ documents: load() });

    window.addEventListener('storage', ({ key }) => {
      if (key === STORAGE_KEY || key === null) {
        this.update({ documents: load() });
      }
    });
  }

  remove(id: string): void {
    const documents = load().filter((recent) => recent.id !== id);

    writeStorage(STORAGE_KEY, documents);

    this.update({ documents });
  }

  save(recent: Recent): void {
    const documents = [recent, ...load().filter(({ id }) => id !== recent.id)]
      .toSorted((a, b) => b.editedAt - a.editedAt)
      .slice(0, MAX_RECENTS);

    writeStorage(STORAGE_KEY, documents);

    this.update({ documents });
  }
}

export const recents = new Recents();
