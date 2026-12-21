import { applyTransaction, deltaToChanges } from '@/lib/changes';
import { EditorState } from '@codemirror/state';
import { expect, test } from 'bun:test';
import { LoroDoc } from 'loro-crdt';

function random(limit: number): number {
  return Math.floor(Math.random() * limit);
}

test('edits mirror between editor and document', () => {
  const [a, b] = [new LoroDoc(), new LoroDoc()];

  let [source, target] = [EditorState.create(), EditorState.create()];

  b.subscribe(({ events }) => {
    for (const { diff } of events) {
      if (diff.type === 'text') {
        target = target.update({ changes: deltaToChanges(diff.diff) }).state;
      }
    }
  });

  for (let i = 0; i < 500; i++) {
    const { length } = source.doc;

    const changes = Array.from({ length: 2 }, () => {
      const from = random(length + 1);

      return {
        from,
        insert: ['foo', '\n', '😀', '😁', ''][random(5)],
        to: Math.min(length, from + random(4)),
      };
    }).toSorted((a, b) => a.from - b.from);

    if (changes[1].from < changes[0].to) {
      continue;
    }

    const transaction = source.update({ changes });

    if (/\p{Surrogate}/u.test(transaction.newDoc.toString())) {
      continue;
    }

    source = transaction.state;

    applyTransaction(a.getText('text'), transaction);

    a.commit();

    b.import(a.export({ from: b.version(), mode: 'update' }));

    expect(a.getText('text').toString()).toBe(source.doc.toString());
    expect(target.doc.toString()).toBe(source.doc.toString());
  }
});

test('replacing half of a surrogate pair replaces the whole pair', () => {
  const doc = new LoroDoc();

  const text = doc.getText('text');

  text.insert(0, 'a😀b');

  const state = EditorState.create({ doc: 'a😀b' });

  applyTransaction(
    text,
    state.update({ changes: { from: 2, insert: '\uDE01', to: 3 } })
  );

  expect(text.toString()).toBe('a😁b');
});
