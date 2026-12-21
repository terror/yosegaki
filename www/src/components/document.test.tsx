import Document from '@/components/document';
import { Session } from '@/lib/session';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { expect, test } from 'bun:test';
import { EphemeralStore } from 'loro-crdt';

test('document', async () => {
  const session = new Session(
    'foo',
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
