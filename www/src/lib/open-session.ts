import { loadPerson } from '@/lib/person';
import type { Session } from '@/lib/session';

export async function openSession(
  documentId: string,
  isNew: boolean
): Promise<Session> {
  const [{ Session }] = await Promise.all([
    import('@/lib/session'),
    import('loro-crdt/web/loro_wasm.js').then(async ({ default: init }) =>
      init()
    ),
  ]);

  const url = new URL('/api/sync', location.href);

  url.protocol = url.protocol.replace('http', 'ws');

  return new Session(documentId, loadPerson(), url.href, isNew);
}
