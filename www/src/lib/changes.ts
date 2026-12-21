import type { ChangeSpec, Text, Transaction } from '@codemirror/state';
import type { Delta, LoroText } from 'loro-crdt';

function splitsSurrogatePair(doc: Text, position: number): boolean {
  return /^[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(
    doc.sliceString(Math.max(0, position - 1), position + 1)
  );
}

export function applyTransaction(text: LoroText, transaction: Transaction) {
  const doc = transaction.startState.doc;

  transaction.changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
    const before = splitsSurrogatePair(doc, fromA) ? 1 : 0;
    const after = splitsSurrogatePair(doc, toA) ? 1 : 0;

    const from = fromB - before;
    const length = toA + after - (fromA - before);

    const insert =
      doc.sliceString(fromA - before, fromA) +
      inserted.toString() +
      doc.sliceString(toA, toA + after);

    if (length > 0) {
      text.delete(from, length);
    }

    if (insert) {
      text.insert(from, insert);
    }
  });
}

export function deltaToChanges(delta: Delta<string>[]): ChangeSpec[] {
  let position = 0;

  return delta.flatMap((operation): ChangeSpec[] => {
    const from = position;

    if (operation.insert !== undefined) {
      return [{ from, insert: operation.insert }];
    }

    position += operation.retain ?? operation.delete;

    return operation.delete === undefined ? [] : [{ from, to: position }];
  });
}
