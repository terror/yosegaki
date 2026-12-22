import { DocumentStore } from '@/lib/document-store';
import { deleteDocument, turnOffViewLinks } from '@/lib/documents';
import { createEditor } from '@/lib/editor';
import { History } from '@/lib/history';
import { Session } from '@/lib/session';
import { waitFor } from '@testing-library/react';
import { expect, spyOn, test } from 'bun:test';

const url = process.env.YOSEGAKI_URL!;

async function open(documentId: string, name: string) {
  const session = new Session(
    documentId,
    { animal: 'otter', color: 'blue', name },
    url
  );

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

  await waitFor(() => {
    expect(document.querySelector('.cm-caret-flag')?.textContent).toBe('bar');
  });

  expect(bar.session.getSnapshot().following).toBe(foo.session.doc.peerIdStr);

  foo.session.greet(bar.session.doc.peerIdStr);

  await waitFor(() => {
    expect(bar.session.getSnapshot().greeting).toMatchObject({
      peer: foo.session.doc.peerIdStr,
      stage: 'received',
    });
  });

  bar.session.greet(foo.session.doc.peerIdStr);

  await waitFor(() => {
    expect(foo.session.getSnapshot().greeting?.stage).toBe('met');
  });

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

  foo.session.nameVersion('baz', foo.session.doc.frontiers(), 'baz');

  await waitFor(() => {
    expect(bar.session.getSnapshot().versions).toMatchObject([
      { author: 'foo', name: 'baz' },
    ]);
  });

  expect(new History(bar.session.doc).segments()).toMatchObject([
    { author: { name: 'foo' } },
    { author: { name: 'bar' } },
    { author: { name: 'foo' } },
  ]);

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

  await waitFor(
    () => {
      expect(foo.text()).toHaveLength(6);
      expect(bar.text()).toBe(foo.text());
      expect(foo.session.getSnapshot().status).toBe('joined');
      expect(bar.session.getSnapshot().status).toBe('joined');
    },
    { timeout: 4000 }
  );

  foo.close();
  bar.close();
});

test('edits made before connecting reach other people', async () => {
  const offline = new Session(
    'baz',
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    ''
  );

  await waitFor(() => {
    expect(offline.getSnapshot().ready).toBe(true);
  });

  offline.text.insert(0, 'foo');
  offline.doc.commit();

  await waitFor(async () => {
    const store = await DocumentStore.open('baz');
    expect(await store.load()).not.toEqual([]);
    store.close();
  });

  const foo = await open('baz', 'foo');

  await waitFor(() => {
    expect(foo.session.getSnapshot().status).toBe('joined');
  });

  indexedDB = new IDBFactory();

  const bar = await open('baz', 'bar');

  await waitFor(() => {
    expect(bar.text()).toBe('foo');
  });

  foo.close();
  bar.close();
});

test('suggestions reach everyone when accepted', async () => {
  const foo = await open('bob', 'foo');
  const bar = await open('bob', 'bar');

  foo.type('foo');

  foo.session.compose();
  foo.session.review.comment('baz');

  foo.session.review.suggest();

  const { draft } = foo.session.review.getSnapshot();

  draft!.text.insert(3, 'bar');
  draft!.doc.commit();

  foo.session.review.submit('');

  await waitFor(() => {
    expect(bar.session.review.getSnapshot()).toMatchObject({
      comments: [{ author: { name: 'foo' }, body: 'baz', from: 0, to: 3 }],
      suggestions: [{ hunks: [{ from: 3, insert: 'bar' }] }],
    });
  });

  expect(bar.view.contentDOM.querySelector('ins')?.textContent).toBe('bar');

  bar.session.review.accept(bar.session.review.getSnapshot().suggestions[0].id);

  bar.type('x');

  await waitFor(() => {
    expect(foo.text()).toBe('xfoobar');
    expect(foo.session.review.getSnapshot().suggestions).toEqual([]);
  });

  const baz = await open('bob', 'baz');

  await waitFor(() => {
    expect(baz.text()).toBe('xfoobar');
  });

  foo.close();
  bar.close();
  baz.close();
});

test('viewers see changes but cannot make them', async () => {
  const foo = await open('viewed', 'foo');

  foo.type('foo');

  const response = await Bun.fetch(
    url.replace('ws', 'http').replace('sync', 'view/viewed'),
    { method: 'POST' }
  );

  const bar = await open(await response.text(), 'bar');

  await waitFor(() => {
    expect(bar.text()).toBe('foo');
    expect(bar.names()).toEqual(['foo']);
  });

  bar.session.text.insert(0, 'bar');
  bar.session.doc.commit();

  foo.type('baz');

  await waitFor(() => {
    expect(bar.text()).toBe('barfoobaz');
  });

  expect(foo.text()).toBe('foobaz');
  expect(foo.names()).toEqual(['foo']);
  expect(bar.session.getSnapshot().status).toBe('joined');

  foo.close();
  bar.close();
});

test('people are told when a document is deleted', async () => {
  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (path: Parameters<typeof fetch>[0], options?: RequestInit) =>
        Bun.fetch(new URL(path as string, url.replace('ws', 'http')), options),
      { preconnect: () => {} }
    )
  );

  const foo = await open('deleted', 'foo');
  const bar = await open('deleted', 'bar');

  foo.type('foo');

  const response = await fetch('/api/view/deleted', { method: 'POST' });

  const baz = await open(await response.text(), 'baz');

  await turnOffViewLinks('deleted');

  await waitFor(
    () => {
      expect(baz.session.getSnapshot().gone).toBe(true);
    },
    { timeout: 4000 }
  );

  expect(foo.session.getSnapshot().status).toBe('joined');

  await deleteDocument('deleted');

  await waitFor(
    () => {
      expect(foo.session.getSnapshot().gone).toBe(true);
      expect(bar.session.getSnapshot().gone).toBe(true);
    },
    { timeout: 4000 }
  );

  expect(bar.text()).toBe('foo');

  foo.close();
  bar.close();
  baz.close();

  request.mockRestore();
}, 10_000);
