import { createTextView } from '@/lib/text-view';
import { expect, test } from 'bun:test';
import { LoroDoc, UndoManager } from 'loro-crdt';

test('replacing selected text remotely collapses the selection', () => {
  const doc = new LoroDoc();

  const text = doc.getText('text');

  text.insert(0, 'foo bar');

  doc.commit();

  const { destroy, view } = createTextView(
    document.body,
    { doc, text, undoManager: new UndoManager(doc, {}) },
    { extensions: [] }
  );

  view.dispatch({ selection: { anchor: 1, head: 2 } });

  const remote = doc.fork();

  remote.getText('text').applyDelta([{ insert: 'baz' }, { delete: 3 }]);

  remote.commit();

  doc.import(remote.export({ mode: 'update' }));

  view.dispatch(view.state.replaceSelection('x'));

  expect(text.toString()).toBe('bazx bar');

  destroy();
});
