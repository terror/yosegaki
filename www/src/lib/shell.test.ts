import { respond } from '@/lib/shell';
import { expect, test } from 'bun:test';

const cache = {
  match: async (request: RequestInfo | URL) =>
    Promise.resolve(
      request === '/' || (request as Request).url.endsWith('/foo.js')
        ? new Response('cached')
        : undefined
    ),
};

test.each<[string, RequestMode, () => Promise<Response>, string]>([
  ['/d/foo', 'navigate', async () => new Response('fresh'), 'fresh'],
  [
    '/d/foo',
    'navigate',
    async () => new Response('foo', { status: 502 }),
    'cached',
  ],
  [
    '/d/foo',
    'navigate',
    async () => Promise.reject(new Error('foo')),
    'cached',
  ],
  ['/d/foo', 'navigate', async () => new Promise(() => {}), 'cached'],
  ['/foo.js', 'cors', async () => new Response('fresh'), 'cached'],
  ['/bar.js', 'cors', async () => new Response('fresh'), 'fresh'],
])('%p %p', async (path, mode, fetch, expected) => {
  const request = { mode, url: `https://foo.com${path}` } as Request;

  const response = await respond(request, { cache, fetch, timeout: 1 });

  expect(await response.text()).toBe(expected);
});
