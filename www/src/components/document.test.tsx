import Document from '@/components/document';
import { useDialog } from '@/hooks/use-dialog';
import { newDocumentId } from '@/lib/document-id';
import { toPage } from '@/lib/export';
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
import { afterEach, expect, spyOn, test } from 'bun:test';
import { EphemeralStore } from 'loro-crdt';

afterEach(cleanup);

function Harness({ session }: { session: Promise<Session> }) {
  const [dialog, setDialog] = useDialog();

  return (
    <Document
      dialog={dialog}
      menu={undefined}
      onCreate={() => {}}
      onDialogChange={setDialog}
      onOpen={() => {}}
      session={session}
    />
  );
}

test('document', async () => {
  const session = new Session(
    newDocumentId(),
    { color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1'
  );

  const store = new EphemeralStore();

  store.set('0', { color: 'green', name: 'bar' });

  await act(async () => {
    render(<Harness session={Promise.resolve(session)} />);
    session.presence.apply(store.encodeAll());
    await Promise.resolve();
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Follow bar' }));

  expect(session.getSnapshot().following).toBe('0');
  expect(
    screen
      .getByRole('button', { name: 'Stop following bar' })
      .getAttribute('aria-pressed')
  ).toBe('true');

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(session.getSnapshot().following).toBeUndefined();

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(await screen.findByRole('option', { name: 'Follow bar' }));

  expect(session.getSnapshot().following).toBe('0');

  fireEvent.click(
    screen.getByRole('button', {
      hidden: true,
      name: 'foo (you). Change your name',
    })
  );

  fireEvent.change(await screen.findByLabelText('Name'), {
    target: { value: 'baz' },
  });

  fireEvent.click(screen.getByLabelText('pink'));

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  await waitFor(() => {
    expect(session.getSnapshot().participants).toContainEqual({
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
    { color: 'blue', name: 'foo' },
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
    { color: 'blue', name: 'foo' },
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
    { color: 'blue', name: 'foo' },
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
    { color: 'blue', name: 'foo' },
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
    { color: 'blue', name: 'foo' },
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
    'Download',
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
