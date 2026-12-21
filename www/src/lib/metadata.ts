import type { LoroDoc } from 'loro-crdt';

export const CHANGE_MERGE_SECONDS = 60;

export const METADATA = 'metadata';

export function commitMetadata(doc: LoroDoc): void {
  doc.commit({ message: METADATA, origin: METADATA });
}
