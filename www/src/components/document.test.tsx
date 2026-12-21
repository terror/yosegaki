import Document from '@/components/document';
import { newDocumentId } from '@/lib/document-id';
import { Session } from '@/lib/session';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, test } from 'bun:test';
import { EphemeralStore } from 'loro-crdt';

afterEach(cleanup);

test('document', async () => {
  const session = new Session(
    newDocumentId(),
    { color: 'blue', name: 'foo' },
    'ws://127.0.0.1:1'
  );

  const store = new EphemeralStore();

  store.set('0', { color: 'green', name: 'bar' });

  await act(async () => {
    render(<Document session={Promise.resolve(session)} />);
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
    true
  );

  await act(async () => {
    render(<Document session={Promise.resolve(session)} />);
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
