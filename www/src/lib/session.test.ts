import { newDocumentId } from '@/lib/document-id';
import { History } from '@/lib/history';
import { Session } from '@/lib/session';
import { settings } from '@/lib/settings';
import { waitFor } from '@testing-library/react';
import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { EphemeralStore } from 'loro-crdt';
import { tryDecode } from 'loro-protocol';

const person = { animal: 'otter', color: 'blue', name: 'foo' } as const;

async function open(documentId = newDocumentId(), initial?: string) {
  const session = new Session(documentId, person, 'ws://127.0.0.1:1', initial);

  await waitFor(() => {
    expect(session.getSnapshot()).toMatchObject({
      ready: true,
      saved: true,
      status: 'reconnecting',
    });
  });

  return session;
}

function type(session: Session, position: number, insert: string) {
  session.text.insert(position, insert);
  session.doc.commit({ origin: 'editor' });
  session.sign();
}

test('edits are saved without a connection', async () => {
  const foo = await open(newDocumentId(), '');

  for (let i = 0; i < 70; i++) {
    type(foo, i, 'a');
    await Promise.resolve();
  }

  const reopen = async () => {
    const session = await open(foo.documentId);
    return session.text.toString();
  };

  await waitFor(async () => {
    expect(await reopen()).toBe('a'.repeat(70));
  });

  expect(await reopen()).toBe('a'.repeat(70));
});

test('edits are reported as unsaved when storage fails', async () => {
  const session = await open(newDocumentId(), '');

  const error = spyOn(console, 'error').mockImplementation(() => {});

  const add = spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
    throw new Error('foo');
  });

  type(session, 0, 'foo');

  await waitFor(() => {
    expect(session.getSnapshot().saved).toBe(false);
  });

  expect(error).toHaveBeenCalledTimes(1);

  add.mockRestore();
  error.mockRestore();
});

test('versions can be named and restored', async () => {
  const session = await open(newDocumentId(), '');

  type(session, 0, 'foo');

  const frontiers = new History(session.doc).frontiers(3);

  session.nameVersion('bar', frontiers, 'baz');

  type(session, 3, 'bar');

  expect(session.getSnapshot().versions).toMatchObject([
    { author: 'foo', frontiers, id: 'baz', name: 'bar' },
  ]);

  session.restore(frontiers);

  expect(session.text.toString()).toBe('foo');
  expect(session.getSnapshot().versions).toHaveLength(1);

  session.undoManager.undo();

  expect(session.text.toString()).toBe('foobar');

  session.nameVersion('', frontiers, 'baz');

  expect(session.getSnapshot().versions).toEqual([]);
});

test('closing saves the first line and later edits', async () => {
  const foo = await open(newDocumentId(), 'foo');

  expect(foo.undoManager.canUndo()).toBe(false);

  type(foo, 3, 'bar');
  type(foo, 6, 'baz');

  foo.destroy();

  const bar = await open(foo.documentId);

  expect(bar.text.toString()).toBe('foobarbaz');
  expect(bar.getSnapshot().editedAt).toBeGreaterThan(0);

  bar.destroy();
});

test('refused changes are reported', async () => {
  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () => Promise.resolve(new Response(null, { status: 204 })),
      { preconnect: () => {} }
    )
  );

  const session = await open(newDocumentId(), '');

  const refuse = (code: number) => {
    session['adaptors'][0].onUpdateError([], code);

    const { full, status } = session.getSnapshot();

    return { full, status };
  };

  expect(refuse(5)).toEqual({ full: true, status: 'error' });
  expect(refuse(127)).toEqual({ full: false, status: 'error' });
  expect(session.getSnapshot().gone).toBe(false);

  request.mockRestore();
});

test('people greet each other', async () => {
  const session = new Session(newDocumentId(), person, 'ws://127.0.0.1:1');

  const store = new EphemeralStore();

  const wave = async (id: string) => {
    await Bun.sleep(2);

    store.set('0', {
      color: 'green',
      name: 'bar',
      wave: { id, to: session.doc.peerIdStr },
    });
    session.presence.apply(store.encodeAll());
  };

  await wave('foo');

  expect(session.getSnapshot().greeting).toEqual({
    id: 'foo',
    peer: '0',
    stage: 'received',
  });

  session.greet('0');

  expect(session.getSnapshot().greeting?.stage).toBe('met');

  session.greet('0');

  expect(session.getSnapshot().greeting?.stage).toBe('sent');
  expect(session.presence.get(session.doc.peerIdStr)).toMatchObject({
    wave: { id: session.getSnapshot().greeting?.id, to: '0' },
  });

  await wave('bar');

  expect(session.getSnapshot().greeting?.stage).toBe('met');

  session.dismiss();

  expect(session.getSnapshot().greeting).toBeUndefined();

  settings.change({ waves: false });

  await wave('baz');

  expect(session.getSnapshot().greeting).toBeUndefined();

  settings.change({ waves: true });

  session.destroy();
});

test('quiet people rest and can be hidden', () => {
  const session = new Session(newDocumentId(), person, 'ws://127.0.0.1:1');

  const store = new EphemeralStore();

  const cursor = session.text.getCursor(0)!.encode();

  const update = (name: string) => {
    store.set('0', { anchor: cursor, color: 'green', head: cursor, name });
    session.presence.apply(store.encodeAll());
  };

  update('bar');

  expect(session.cursors()).toMatchObject([{ name: 'bar', resting: false }]);

  setSystemTime(Date.now() + 60_000);

  update('baz');

  expect(session.getSnapshot().resting).toEqual(new Set(['0']));
  expect(session.cursors()).toMatchObject([{ name: 'baz', resting: true }]);

  session.setAlone(true);

  expect(session.cursors()).toEqual([]);

  session.setAlone(false);
  session.destroy();
  setSystemTime();
});

test('interrupted joins are retried', async () => {
  const joins: (string | undefined)[][] = [];

  const server = Bun.serve({
    fetch: (request, server) =>
      server.upgrade(request) ? undefined : new Response(),
    port: 0,
    websocket: {
      message(socket, message) {
        if (typeof message === 'string') {
          return;
        }

        joins.at(-1)?.push(tryDecode(message)?.crdt);

        if (joins.length === 1) {
          socket.close();
        }
      },
      open() {
        joins.push([]);
      },
    },
  });

  const session = new Session(
    newDocumentId(),
    person,
    `ws://127.0.0.1:${server.port}`
  );

  await waitFor(
    () => {
      expect(joins[1]).toEqual(['%LOR', '%EPH']);
    },
    { timeout: 4000 }
  );

  session.destroy();

  await server.stop(true);
});
