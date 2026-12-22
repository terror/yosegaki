import { readMarkdown } from '@/lib/import';
import { expect, test } from 'bun:test';

async function read(...parts: BlobPart[]) {
  return readMarkdown(new File(parts, 'foo')).catch(
    (error: unknown) => (error as Error).message
  );
}

test('files are read as text', async () => {
  expect(await read('\uFEFFfoo\r\nbar\rbaz\n')).toBe('foo\nbar\nbaz\n');
  expect(await read(Uint8Array.of(0xff))).toBe('That file isn’t plain text.');
  expect(await read('foo\0')).toBe('That file isn’t plain text.');
  expect(await read('a'.repeat(4 * 1024 * 1024 + 1))).toBe(
    'That file is larger than 4 MB.'
  );
});
