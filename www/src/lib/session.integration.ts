import { createEditor } from '@/lib/editor';
import { Session } from '@/lib/session';
import { waitFor } from '@testing-library/react';
import { expect, test } from 'bun:test';

const url = process.env.YOSEGAKI_URL!;

async function open(documentId: string, name: string) {
  const session = new Session(documentId, { color: 'blue', name }, url);

  await waitFor(() => {
    expect(session.getSnapshot().ready).toBe(true);
  });

  const editor = createEditor(document.body, session);

  return {
    close() {
      editor.destroy();
      session.destroy();
    },
    names: () =>
      session
        .getSnapshot()
        .participants.map(({ name }) => name)
        .toSorted(),
    session,
    text: () => editor.view.state.doc.toString(),
    type(insert: string) {
      const { head } = editor.view.state.selection.main;

      editor.view.dispatch({
        changes: { from: head, insert },
        selection: { anchor: head + insert.length },
      });
    },
    view: editor.view,
  };
}

test('people write together', async () => {
  const foo = await open('foo', 'foo');
  const bar = await open('foo', 'bar');

  await waitFor(() => {
    expect(bar.names()).toEqual(['bar', 'foo']);
  });

  bar.session.follow(foo.session.doc.peerIdStr);

  foo.type('# foo\n😀');

  await waitFor(() => {
    expect(bar.text()).toBe('# foo\n😀');
    expect(bar.names()).toEqual(['bar', 'foo']);
    expect(bar.session.cursors()).toMatchObject([
      { anchor: 8, head: 8, name: 'foo' },
    ]);
  });

  expect(bar.session.getSnapshot().title).toBe('foo');
  expect(document.querySelector('.cm-person-flag')?.textContent).toBe('bar');

  expect(bar.session.getSnapshot().following).toBe(foo.session.doc.peerIdStr);

  bar.type('bar\n');

  expect(bar.session.getSnapshot().following).toBeUndefined();

  await waitFor(() => {
    expect(foo.text()).toBe('bar\n# foo\n😀');
    expect(foo.view.state.selection.main.head).toBe(12);
  });

  foo.session.undoManager.undo();

  await waitFor(() => {
    expect(foo.text()).toBe('bar\n');
    expect(bar.text()).toBe('bar\n');
  });

  foo.session.undoManager.redo();

  await waitFor(() => {
    expect(foo.text()).toBe('bar\n# foo\n😀');
    expect(bar.text()).toBe('bar\n# foo\n😀');
  });

  bar.session.follow(foo.session.doc.peerIdStr);

  foo.close();

  await waitFor(() => {
    expect(bar.session.getSnapshot().following).toBeUndefined();
    expect(bar.names()).toEqual(['bar']);
    expect(bar.session.cursors()).toEqual([]);
  });

  bar.close();
});

test('offline edits merge after reconnecting', async () => {
  const foo = await open('bar', 'foo');
  const bar = await open('bar', 'bar');

  window.dispatchEvent(new Event('offline'));

  await waitFor(() => {
    expect(foo.session.getSnapshot().status).toBe('reconnecting');
    expect(bar.session.getSnapshot().status).toBe('reconnecting');
  });

  foo.type('foo');
  bar.type('bar');

  expect(foo.text()).toBe('foo');
  expect(bar.text()).toBe('bar');

  window.dispatchEvent(new Event('online'));

  await waitFor(() => {
    expect(foo.text()).toHaveLength(6);
    expect(bar.text()).toBe(foo.text());
  });

  foo.close();
  bar.close();
});
