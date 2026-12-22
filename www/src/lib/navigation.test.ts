import { newDocumentId } from '@/lib/document-id';
import { Navigation } from '@/lib/navigation';
import { Session } from '@/lib/session';
import { afterEach, expect, spyOn, test } from 'bun:test';

const person = { animal: 'otter', color: 'blue', name: 'foo' } as const;

afterEach(() => {
  history.replaceState(null, '', '/');
});

function prevent(event: Event) {
  event.preventDefault();
}

function open(path: string) {
  history.replaceState(null, '', path);

  const sessions: Session[] = [];

  const navigation = new Navigation(async (documentId, initial, cursor) => {
    const session = new Session(
      documentId,
      person,
      'ws://127.0.0.1:1',
      initial,
      cursor
    );

    sessions.push(session);

    return Promise.resolve(session);
  });

  return { navigation, sessions };
}

test('unknown paths lead home', () => {
  const { navigation, sessions } = open('/foo');

  expect(location.pathname).toBe('/');
  expect(sessions).toEqual([]);

  navigation.destroy();
});

test('opening another document closes the last one', async () => {
  const [foo, bar] = [newDocumentId(), newDocumentId()];

  const { navigation, sessions } = open(`/d/${foo}`);

  const destroy = spyOn(sessions[0], 'destroy');

  navigation.open(foo);

  expect(sessions).toHaveLength(1);

  navigation.open(bar);

  await navigation.getSnapshot().session;

  expect(location.pathname).toBe(`/d/${bar}`);
  expect(sessions.map(({ documentId }) => documentId)).toEqual([foo, bar]);
  expect(destroy).toHaveBeenCalledTimes(1);

  navigation.create('baz');

  expect(sessions[2].cursor).toBe(3);
  expect(location.pathname).toBe(`/d/${sessions[2].documentId}`);

  history.replaceState(null, '', '/');

  window.dispatchEvent(new PopStateEvent('popstate'));

  expect(navigation.getSnapshot()).toEqual({
    documentId: undefined,
    session: undefined,
  });

  navigation.destroy();
});

test('unsent work can be kept', () => {
  const { navigation, sessions } = open(`/d/${newDocumentId()}`);

  const [{ documentId }] = sessions;

  const confirm = spyOn(window, 'confirm').mockReturnValue(false);

  window.addEventListener('beforeunload', prevent);

  navigation.open(undefined);

  history.replaceState(null, '', '/');

  window.dispatchEvent(new PopStateEvent('popstate'));

  expect(navigation.getSnapshot().documentId).toBe(documentId);
  expect(location.pathname).toBe(`/d/${documentId}`);

  confirm.mockReturnValue(true);

  navigation.open(undefined);

  expect(location.pathname).toBe('/');

  window.removeEventListener('beforeunload', prevent);
  confirm.mockRestore();
  navigation.destroy();
});
