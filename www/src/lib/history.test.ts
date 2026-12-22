import { History } from '@/lib/history';
import { METADATA } from '@/lib/metadata';
import { expect, test } from 'bun:test';
import { LoroDoc, type PeerID } from 'loro-crdt';

const bar = { animal: 'otter', color: 'green', name: 'bar' } as const;

const foo = { animal: 'otter', color: 'blue', name: 'foo' } as const;

function edit(
  doc: LoroDoc,
  peer: PeerID,
  timestamp: number,
  change: () => void,
  message?: string
) {
  doc.setPeerId(peer);
  change();
  doc.commit({ message, timestamp });
}

test('history', () => {
  const doc = new LoroDoc();

  const text = doc.getText('text');

  const sign = (peer: PeerID, person: typeof bar | typeof foo) => {
    edit(
      doc,
      peer,
      0,
      () => {
        doc.getMap('people').set(peer, person);
      },
      METADATA
    );
  };

  edit(doc, '1', 1000, () => {
    text.insert(0, 'foo😀');
  });

  sign('1', foo);

  edit(doc, '2', 1060, () => {
    text.insert(0, 'bar');
  });

  sign('2', bar);

  edit(doc, '3', 2000, () => {
    text.delete(0, 1);
  });

  const history = new History(doc);

  expect(history.length).toBe(8);

  expect(history.moments()).toEqual([
    { authors: [foo, bar], position: 7, timestamp: 1_060_000 },
    { authors: [{ name: 'Someone' }], position: 8, timestamp: 2_000_000 },
  ]);

  expect(history.segments()).toEqual([
    { author: foo, from: 0, to: 4 },
    { author: bar, from: 4, to: 7 },
    { author: { name: 'Someone' }, from: 7, to: 8 },
  ]);

  expect(history.authors(4)).toEqual([foo]);
  expect(history.authors(5)).toEqual([foo, bar]);

  expect(history.timestamp(0)).toBeUndefined();
  expect(history.timestamp(5)).toBe(1_060_000);

  const texts = Array.from({ length: 9 }, (_, position) => {
    const frontiers = history.frontiers(position);

    expect(history.contains(frontiers)).toBe(true);
    expect(history.position(frontiers)).toBe(position);

    history.checkout(frontiers);

    return history.text.toString();
  });

  expect(texts).toEqual([
    '',
    'f',
    'fo',
    'foo',
    'foo😀',
    'bfoo😀',
    'bafoo😀',
    'barfoo😀',
    'arfoo😀',
  ]);

  expect(history.written(0, 7)).toEqual([
    { author: bar, from: 0, to: 2 },
    { author: foo, from: 2, to: 7 },
  ]);

  expect(history.contains([{ counter: 0, peer: '4' }])).toBe(false);
});
