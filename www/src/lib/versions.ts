import type { OpId, Value } from 'loro-crdt';

export type Version = {
  author: string;
  frontiers: OpId[];
  id: string;
  name: string;
  timestamp: number;
};

function isOpId(value: Value | undefined): value is OpId {
  return (
    typeof value === 'object' &&
    value !== null &&
    'counter' in value &&
    'peer' in value &&
    typeof value.counter === 'number' &&
    typeof value.peer === 'string' &&
    /^\d+$/.test(value.peer)
  );
}

export function parseVersion(id: string, value: unknown): Version | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const { author, frontiers, name, timestamp }: Record<string, unknown> = {
    ...value,
  };

  return typeof author === 'string' &&
    typeof name === 'string' &&
    typeof timestamp === 'number' &&
    Array.isArray(frontiers) &&
    frontiers.every(isOpId)
    ? { author, frontiers, id, name, timestamp }
    : undefined;
}
