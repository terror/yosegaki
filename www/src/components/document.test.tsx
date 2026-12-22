import Document from '@/components/document';
import { useDialog } from '@/hooks/use-dialog';
import { newDocumentId } from '@/lib/document-id';
import { DocumentStore } from '@/lib/document-store';
import { toPage } from '@/lib/export';
import { recents } from '@/lib/recents';
import { Session } from '@/lib/session';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { EphemeralStore } from 'loro-crdt';

afterEach(cleanup);

function Harness({
  onCreate = () => {},
  onOpen = () => {},
  session,
}: {
  onCreate?: (initial?: string, cursor?: number) => void;
  onOpen?: (documentId: string | undefined) => void;
  session: Promise<Session>;
}) {
  const [dialog, setDialog] = useDialog();

  return (
    <Document
      dialog={dialog}
      menu={undefined}
      onCreate={onCreate}
      onDialogChange={setDialog}
      onOpen={onOpen}
      session={session}
    />
  );
}

test('document', async () => {
  const session = new Session(
    newDocumentId(),
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1'
  );

  const store = new EphemeralStore();

  store.set('0', { animal: 'otter', color: 'green', name: 'bar' });

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    session.presence.apply(store.encodeAll());
    await Promise.resolve();
  });

  const alone = await screen.findByRole('button', { name: 'Just me' });

  fireEvent.click(alone);

  expect(alone.getAttribute('aria-pressed')).toBe('true');

  fireEvent.click(alone);

  fireEvent.click(screen.getByRole('button', { name: 'bar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Wave' }));

  expect(session.getSnapshot().greeting).toMatchObject({
    peer: '0',
    stage: 'sent',
  });

  act(() => {
    session.dismiss();
  });

  fireEvent.click(screen.getByRole('button', { name: 'Follow' }));

  expect(session.getSnapshot().following).toBe('0');

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(session.getSnapshot().following).toBeUndefined();

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(await screen.findByRole('option', { name: 'Follow bar' }));

  expect(session.getSnapshot().following).toBe('0');

  fireEvent.click(
    screen.getByRole('button', {
      hidden: true,
      name: 'foo (you). Change your name or animal',
    })
  );

  fireEvent.change(await screen.findByLabelText('Name'), {
    target: { value: 'baz' },
  });

  fireEvent.click(screen.getByLabelText('Owl'));
  fireEvent.click(screen.getByLabelText('pink'));

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(session.getSnapshot().participants).toContainEqual({
      animal: 'owl',
      color: 'pink',
      name: 'baz',
      peer: session.doc.peerIdStr,
      self: true,
    });
  });
});

test('history', async () => {
  const session = new Session(
    newDocumentId(),
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    ''
  );

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    await Promise.resolve();
  });

  await waitFor(() => {
    expect(session.getSnapshot().ready).toBe(true);
  });

  act(() => {
    session.text.insert(0, 'foo');
    session.doc.commit();
    session.sign();
  });

  fireEvent.click(screen.getByRole('button', { name: 'History' }));

  const past = screen.getByLabelText('Past version');

  expect(past.textContent).toBe('foo');

  fireEvent.change(screen.getByLabelText('Point in history'), {
    target: { value: '2' },
  });

  expect(past.textContent).toBe('fo');

  fireEvent.change(screen.getByLabelText('Version name'), {
    target: { value: 'bar' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  fireEvent.click(screen.getByRole('button', { name: /^Blank page/ }));

  expect(past.textContent).toBe('');

  fireEvent.click(screen.getByRole('button', { name: 'bar Named by foo' }));

  expect(past.textContent).toBe('fo');

  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

  expect(screen.queryByLabelText('Past version')).toBeNull();
  expect(screen.getByLabelText('Document').textContent).toBe('fo');
});

test('comments and suggestions', async () => {
  const session = new Session(
    newDocumentId(),
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    ''
  );

  session.text.insert(0, 'foo');
  session.doc.commit();

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    await Promise.resolve();
  });

  await waitFor(() => {
    expect(session.getSnapshot().ready).toBe(true);
  });

  act(() => {
    session.compose();
  });

  fireEvent.change(
    await screen.findByLabelText('Comment', { selector: 'textarea' }),
    {
      target: { value: 'bar' },
    }
  );

  fireEvent.click(
    within(screen.getByRole('region', { name: 'New comment' })).getByRole(
      'button',
      { name: 'Comment' }
    )
  );

  const comment = await screen.findByRole('region', { name: 'Comment by foo' });

  expect(comment.textContent).toContain('“foo”bar');

  fireEvent.click(within(comment).getByRole('button', { name: 'Reply' }));

  fireEvent.change(
    within(comment).getByLabelText('Reply', { selector: 'textarea' }),
    {
      target: { value: 'baz' },
    }
  );

  fireEvent.click(within(comment).getByRole('button', { name: 'Reply' }));

  await within(comment).findByText('baz');

  fireEvent.click(within(comment).getByRole('button', { name: 'Resolve' }));

  await waitFor(() => {
    expect(comment.isConnected).toBe(false);
  });

  act(() => {
    session.review.suggest();
  });

  const { draft } = session.review.getSnapshot();

  act(() => {
    draft!.text.insert(3, 'bob');
    draft!.doc.commit();
  });

  const send = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Send suggestion',
  });

  await waitFor(() => {
    expect(send.disabled).toBe(false);
  });

  expect(
    screen.getByLabelText('Suggested text').querySelector('ins')?.textContent
  ).toBe('bob');

  fireEvent.click(send);

  const suggestion = await screen.findByRole('region', {
    name: 'Suggestion by foo',
  });

  expect(suggestion.textContent).toContain('Add “bob”');
  expect(session.text.toString()).toBe('foo');

  fireEvent.click(within(suggestion).getByRole('button', { name: 'Accept' }));

  expect(session.text.toString()).toBe('foobob');

  await waitFor(() => {
    expect(suggestion.isConnected).toBe(false);
  });
});

test('documents can be downloaded', async () => {
  const session = new Session(
    newDocumentId(),
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    '# foo'
  );

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    await Promise.resolve();
  });

  await screen.findByLabelText('Document');

  const blobs: Blob[] = [];

  const create = spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return 'blob:foo';
  });

  const names: string[] = [];

  const click = spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
    function (this: HTMLAnchorElement) {
      names.push(this.download);
    }
  );

  for (const name of ['Download as Markdown', 'Download as a web page']) {
    fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });
    fireEvent.click(await screen.findByRole('option', { name }));

    await waitFor(() => {
      expect(screen.queryByRole('option', { name })).toBeNull();
    });
  }

  await waitFor(() => {
    expect(names).toEqual(['foo.md', 'foo.html']);
  });

  expect(await blobs[0].text()).toBe('# foo');
  expect(await blobs[1].text()).toBe(toPage('foo', '# foo'));

  click.mockRestore();
  create.mockRestore();
});

test('links can be copied', async () => {
  const session = new Session(
    'foo',
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    ''
  );

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Promise.resolve(new Response('v/bar')), {
      preconnect: () => {},
    })
  );

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    await Promise.resolve();
  });

  for (const [name, link] of [
    ['Copy link to edit', location.href],
    ['Copy link to view', 'http://localhost/v/bar'],
  ]) {
    fireEvent.click(
      screen.getAllByRole('button', { name: /^(Share|Copied)$/ })[0]
    );
    fireEvent.click(await screen.findByRole('menuitem', { name }));

    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe(link);
    });
  }

  await screen.findAllByRole('button', { name: 'Copied' });

  expect(request).toHaveBeenCalledWith('/api/view/foo', { method: 'POST' });

  request.mockRestore();
});

test('viewers cannot make changes', async () => {
  const session = new Session(
    'v/foo',
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    'foo'
  );

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    await Promise.resolve();
  });

  const content = await screen.findByLabelText('Document');

  act(() => {
    session.review.compose(0, 3);
    session.review.comment('bar');
  });

  await screen.findByRole('region', { name: 'Comment by foo' });

  expect(session.getSnapshot().participants).toEqual([]);
  expect(content.contentEditable).toBe('false');

  fireEvent.keyDown(content, { ctrlKey: true, key: 'b' });

  expect(session.text.toString()).toBe('foo');

  expect(
    screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent)
  ).toEqual([
    'Comments and suggestions',
    'History',
    'More',
    'Copy link',
    'Copy link',
    'Close comments',
    '“foo”',
  ]);

  fireEvent.click(screen.getByRole('button', { name: 'History' }));

  expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
  expect(screen.queryByLabelText('Version name')).toBeNull();

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  await screen.findByRole('option', { name: 'Copy link' });

  for (const name of ['Change your name', 'Comment', 'Suggest an edit']) {
    expect(screen.queryByRole('option', { name })).toBeNull();
  }
});

function respond(status: number) {
  return spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Promise.resolve(new Response(null, { status })), {
      preconnect: () => {},
    })
  );
}

async function show(documentId: string) {
  const session = new Session(
    documentId,
    { animal: 'otter', color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1',
    'foo'
  );

  const onCreate = mock();
  const onOpen = mock();

  await act(async () => {
    render(
      <Harness
        onCreate={onCreate}
        onOpen={onOpen}
        session={Promise.resolve(session)}
      />
    );
    await Promise.resolve();
  });

  await screen.findByLabelText('Document');

  const saved = async () => {
    const store = await DocumentStore.open(documentId);
    const updates = await store.load();
    store.close();
    return updates.length > 0;
  };

  await waitFor(async () => {
    expect(await saved()).toBe(true);
    expect(recents.getSnapshot().documents[0].id).toBe(documentId);
  });

  const isForgotten = async () =>
    !(await saved()) &&
    recents.getSnapshot().documents.every(({ id }) => id !== documentId);

  return { isForgotten, onCreate, onOpen, session };
}

async function run(name: string) {
  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });
  fireEvent.click(await screen.findByRole('option', { name }));
}

test('documents can be deleted', async () => {
  const documentId = newDocumentId();

  const { isForgotten, onOpen } = await show(documentId);

  await run('Delete for everyone');

  const log = spyOn(console, 'error').mockImplementation(() => {});

  const failure = respond(404);

  fireEvent.click(
    await screen.findByRole('button', { name: 'Delete for everyone' })
  );

  expect((await screen.findByRole('alert')).textContent).toBe(
    'That didn’t work. Check your connection and try again.'
  );
  expect(await isForgotten()).toBe(false);

  failure.mockRestore();
  log.mockRestore();

  const success = respond(204);

  fireEvent.click(screen.getByRole('button', { name: 'Delete for everyone' }));

  await waitFor(() => {
    expect(onOpen).toHaveBeenCalledWith(undefined);
  });

  expect(success).toHaveBeenCalledWith(`/api/documents/${documentId}`, {
    method: 'DELETE',
  });
  expect(await isForgotten()).toBe(true);

  success.mockRestore();
});

test('documents can be removed from this device', async () => {
  const { isForgotten, onOpen } = await show(newDocumentId());

  const request = respond(204);

  await run('Remove from this device');

  fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

  await waitFor(() => {
    expect(onOpen).toHaveBeenCalledWith(undefined);
  });

  expect(request).not.toHaveBeenCalled();
  expect(await isForgotten()).toBe(true);

  request.mockRestore();
});

test('view links can be turned off', async () => {
  const documentId = newDocumentId();

  await show(documentId);

  const request = respond(204);

  await run('Turn off view links');

  fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  expect(request).toHaveBeenCalledWith(`/api/view/${documentId}`, {
    method: 'DELETE',
  });

  request.mockRestore();
});

test('people can keep a copy of a deleted document', async () => {
  const { isForgotten, onCreate, session } = await show(newDocumentId());

  const request = respond(410);

  await act(async () => session['check']());

  screen.getByRole('heading', { name: 'This document was deleted' });

  expect(await isForgotten()).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Keep a copy' }));

  await waitFor(() => {
    expect(onCreate).toHaveBeenCalledWith('foo', 0);
  });

  expect(await isForgotten()).toBe(true);

  request.mockRestore();
});

test('viewers lose access when a link is turned off', async () => {
  const { isForgotten, session } = await show('v/bar');

  const request = respond(410);

  await act(async () => session['check']());

  screen.getByRole('heading', { name: 'This link no longer works' });

  expect(screen.queryByRole('button', { name: 'Keep a copy' })).toBeNull();
  expect(await isForgotten()).toBe(true);

  request.mockRestore();
});
