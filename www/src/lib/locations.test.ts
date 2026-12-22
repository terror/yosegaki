import { Locations } from '@/lib/locations';
import { expect, spyOn, test } from 'bun:test';
import { Cursor, LoroDoc } from 'loro-crdt';

test('deleted cursors are replaced with their updates', () => {
  const doc = new LoroDoc();

  const text = doc.getText('text');

  text.insert(0, 'foo bar');

  const cursor = text.getCursor(4)!.encode();

  const locations = new Locations(doc);

  expect(locations.locate(cursor)).toEqual({ deleted: false, offset: 4 });

  text.delete(3, 3);
  doc.commit();

  expect(locations.locate(cursor)).toEqual({ deleted: true, offset: 3 });

  const decode = spyOn(Cursor, 'decode');

  text.insert(0, 'baz');
  doc.commit();

  expect(locations.locate(cursor)).toEqual({ deleted: true, offset: 6 });

  expect(decode.mock.calls[0][0]).not.toEqual(cursor);

  decode.mockRestore();
});
