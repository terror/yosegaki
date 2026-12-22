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
  expect(documentPath('v/foo')).toBe('/v/foo');
  expect(parseDocumentId('/v/foo')).toBe('v/foo');
  expect(parseDocumentId('/')).toBeUndefined();
  expect(parseDocumentId('/d/v/foo')).toBeUndefined();
  expect(parseDocumentId('/d/foo/bar')).toBeUndefined();
});
