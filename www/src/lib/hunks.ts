import type { Delta } from 'loro-crdt';

const SNIPPET_LENGTH = 60;

export type Hunk = {
  from: number;
  insert: string;
  removed: string;
  to: number;
};

export function toHunks(delta: Delta<string>[], source: string): Hunk[] {
  const hunks: Hunk[] = [];

  let position = 0;

  for (const operation of delta) {
    if (operation.retain !== undefined) {
      position += operation.retain;
      continue;
    }

    const last = hunks.at(-1);

    const hunk =
      last?.to === position
        ? last
        : { from: position, insert: '', removed: '', to: position };

    if (hunk !== last) {
      hunks.push(hunk);
    }

    if (operation.insert === undefined) {
      position += operation.delete;
      hunk.removed += source.slice(hunk.to, position);
      hunk.to = position;
    } else {
      hunk.insert += operation.insert;
    }
  }

  return hunks;
}

export function quote(text: string): string {
  const characters = Array.from(text.trim().replaceAll(/\s+/g, ' '));

  const snippet =
    characters.length > SNIPPET_LENGTH
      ? `${characters.slice(0, SNIPPET_LENGTH).join('')}…`
      : characters.join('');

  return `“${snippet}”`;
}

export function describeHunk({ insert, removed }: Hunk): string {
  if (!insert.trim() && !removed.trim()) {
    return 'Change spacing';
  }

  if (!removed.trim()) {
    return `Add ${quote(insert)}`;
  }

  if (!insert.trim()) {
    return `Delete ${quote(removed)}`;
  }

  return `Replace ${quote(removed)} with ${quote(insert)}`;
}
