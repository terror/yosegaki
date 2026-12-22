import App from '@/app';
import { Navigation } from '@/lib/navigation';
import { loadPerson } from '@/lib/person';
import { recents } from '@/lib/recents';
import { Session } from '@/lib/session';
import { parsePreferences, settings } from '@/lib/settings';
import { readStorage } from '@/lib/storage';
import { chosenTheme, setTheme } from '@/lib/theme';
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

function spellcheck() {
  return screen.getByLabelText('Document').getAttribute('spellcheck');
}

test('documents can be started, found, and reopened', async () => {
  recents.save({ editedAt: Date.now(), id: 'foo', title: 'foo' });

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () =>
        Promise.resolve(
          Response.json({
            foo: [{ animal: 'otter', color: 'green', name: 'bar' }],
          })
        ),
      { preconnect: () => {} }
    )
  );

  const navigation = new Navigation(async (documentId, initial, cursor) =>
    Promise.resolve(
      new Session(
        documentId,
        { animal: 'otter', color: 'blue', name: 'baz' },
        'ws://127.0.0.1:1',
        initial,
        cursor
      )
    )
  );

  render(<App navigation={navigation} />);

  const recent = within(screen.getByRole('region', { name: 'Recent' }));

  expect(recent.getByRole('link').textContent).toBe('fooEdited today');

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(
    await screen.findByRole('option', { name: 'Change your name or animal' })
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
    expect(recent.getByRole('link').textContent).toBe('foobar is here');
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

  fireEvent.keyDown(window, { ctrlKey: true, key: ',' });

  const dialog = within(
    await screen.findByRole('dialog', { name: 'Settings' })
  );

  expect(spellcheck()).toBe('true');

  fireEvent.click(dialog.getByRole('switch', { name: 'Check spelling' }));

  expect(spellcheck()).toBe('false');

  fireEvent.click(dialog.getByRole('switch', { name: 'Waves' }));
  fireEvent.click(dialog.getByRole('radio', { name: 'dark' }));
  fireEvent.click(dialog.getByRole('radio', { name: 'large' }));
  fireEvent.click(dialog.getByRole('radio', { name: 'serif' }));
  fireEvent.click(dialog.getByRole('radio', { name: 'less' }));

  expect(chosenTheme()).toBe('dark');
  expect(settings.getSnapshot()).toEqual({
    spelling: false,
    still: true,
    textSize: 'large',
    typeface: 'serif',
    waves: false,
  });

  setTheme(undefined);
  settings.change(parsePreferences(undefined));

  fireEvent.click(dialog.getByRole('button', { name: 'Change' }));

  await screen.findByRole('dialog', { name: 'This is you' });

  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'Escape' });

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  const sidebar = within(screen.getByRole('navigation', { name: 'Documents' }));

  expect(
    sidebar.getByRole('link', { name: 'bob' }).getAttribute('aria-current')
  ).toBe('page');

  const handle = screen.getByRole('separator', { name: 'Resize sidebar' });

  fireEvent.pointerDown(handle, { clientX: 250, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientX: 302, pointerId: 1 });
  fireEvent.pointerUp(handle, { clientX: 302, pointerId: 1 });
  fireEvent.pointerMove(handle, { clientX: 350, pointerId: 1 });

  expect(readStorage('sidebar-width')).toBe(300);

  fireEvent.keyDown(handle, { key: 'ArrowLeft' });

  expect(readStorage('sidebar-width')).toBe(284);
  expect(screen.getByRole('navigation').style.width).toBe('284px');

  fireEvent.doubleClick(handle);

  expect(readStorage('sidebar-width')).toBe(248);

  fireEvent.click(sidebar.getByRole('button', { name: 'Hide sidebar' }));

  await waitFor(() => {
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  fireEvent.keyDown(window, { ctrlKey: true, key: 'k' });

  fireEvent.click(await screen.findByRole('option', { name: 'Go home' }));

  expect(location.pathname).toBe('/');
  expect(
    screen.getByRole('heading', { hidden: true, name: 'What are we writing?' })
      .tagName
  ).toBe('H1');

  const picker = screen.getByLabelText('Markdown file');

  fireEvent.change(picker, {
    target: { files: [new File([Uint8Array.of(0)], 'foo')] },
  });

  expect((await screen.findByRole('alert')).textContent).toBe(
    'That file isn’t plain text.'
  );

  fireEvent.drop(window, {
    dataTransfer: { files: [new File(['foo\r\nbar'], 'foo.md')] },
  });

  await waitFor(() => {
    expect(navigation.getSnapshot().session).toBeDefined();
  });

  await screen.findByLabelText('Document');

  const imported = await navigation.getSnapshot().session;

  expect(imported?.text.toString()).toBe('foo\nbar');
  expect(imported?.cursor).toBe(0);

  navigation.destroy();
  request.mockRestore();
  localStorage.clear();
});
