import { loadPerson } from '@/lib/person';
import type { Session } from '@/lib/session';

export async function loadModules() {
  const [{ Session }] = await Promise.all([
    import('@/lib/session'),
    import('loro-crdt/web/loro_wasm.js').then(async ({ default: init }) =>
      init()
    ),
  ]);

  return { Session };
}

export async function openSession(
  documentId: string,
  initial?: string,
  cursor?: number
): Promise<Session> {
  const { Session } = await loadModules();

  const url = new URL('/api/sync', location.href);

  url.protocol = url.protocol.replace('http', 'ws');

  return new Session(documentId, loadPerson(), url.href, initial, cursor);
}
