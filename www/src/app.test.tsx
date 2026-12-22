import App from '@/app';
import { Navigation } from '@/lib/navigation';
import { loadPerson } from '@/lib/person';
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
import { afterEach, expect, spyOn, test } from 'bun:test';

afterEach(cleanup);

test('documents can be started, found, and reopened', async () => {
  recents.save({ editedAt: Date.now(), id: 'foo', title: 'foo' });

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () =>
        Promise.resolve(
          Response.json({ foo: [{ color: 'green', name: 'bar' }] })
        ),
      { preconnect: () => {} }
    )
  );

  const navigation = new Navigation(async (documentId, initial) =>
    Promise.resolve(
      new Session(
        documentId,
        { color: 'blue', name: 'baz' },
        'ws://127.0.0.1:1',
        initial
      )
    )
  );

  render(<App navigation={navigation} />);

  const recent = within(screen.getByRole('region', { name: 'Recent' }));

  expect(recent.getByRole('link').textContent).toBe('fooEdited today');

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(
    await screen.findByRole('option', { name: 'Change your name' })
  );

  fireEvent.change(await screen.findByLabelText('Name'), {
    target: { value: 'baz' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(loadPerson().name).toBe('baz');

  await waitFor(() => {
    expect(screen.queryByLabelText('Name')).toBeNull();
  });

  await waitFor(() => {
    expect(recent.getByRole('link').textContent).toBe('foobar is hereB');
  });

  fireEvent.change(screen.getByLabelText('Title or first line'), {
    target: { value: 'bob' },
  });

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create document' }));
    await navigation.getSnapshot().session;
  });

  const { documentId } = navigation.getSnapshot();

  expect(location.pathname).toBe(`/d/${documentId}`);

  await screen.findByLabelText('Document');

  const session = await navigation.getSnapshot().session;

  expect(session?.text.toString()).toBe('# bob\n\n');
  expect(screen.getByRole('heading', { name: 'bob' }).tagName).toBe('H1');

  const sidebar = within(screen.getByRole('navigation', { name: 'Documents' }));

  expect(
    sidebar.getByRole('link', { name: 'bob' }).getAttribute('aria-current')
  ).toBe('page');

  fireEvent.click(sidebar.getByRole('button', { name: 'Hide sidebar' }));

  expect(screen.queryByRole('navigation')).toBeNull();

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(await screen.findByRole('option', { name: 'Go home' }));

  expect(location.pathname).toBe('/');
  expect(
    screen.getByRole('heading', { hidden: true, name: 'What are we writing?' })
      .tagName
  ).toBe('H1');

  navigation.destroy();
  request.mockRestore();
  localStorage.clear();
});
