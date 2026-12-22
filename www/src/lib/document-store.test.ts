import { newDocumentId } from '@/lib/document-id';
import { DocumentStore } from '@/lib/document-store';
import { expect, test } from 'bun:test';

test('document store', async () => {
  const foo = await DocumentStore.open(newDocumentId());
  const bar = await DocumentStore.open(newDocumentId());

  await foo.append(Uint8Array.of(0));
  await bar.append(Uint8Array.of(1));
  await foo.append(Uint8Array.of(2));

  expect(await foo.load()).toEqual([Uint8Array.of(0), Uint8Array.of(2)]);

  await foo.append(Uint8Array.of(3));
  await foo.compact(Uint8Array.of(4));

  expect(await foo.load()).toEqual([Uint8Array.of(3), Uint8Array.of(4)]);

  await foo.clear();

  expect(await foo.load()).toEqual([]);
  expect(await bar.load()).toEqual([Uint8Array.of(1)]);

  foo.close();
  bar.close();
});
