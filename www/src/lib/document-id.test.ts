import {
  documentPath,
  newDocumentId,
  parseDocumentId,
} from '@/lib/document-id';
import { expect, test } from 'bun:test';

test('document id', () => {
  const id = newDocumentId();

  expect(id).toHaveLength(16);
  expect(parseDocumentId(documentPath(id))).toBe(id);
  expect(parseDocumentId('/')).toBeUndefined();
  expect(parseDocumentId('/d/foo/bar')).toBeUndefined();
});
