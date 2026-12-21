/// <reference lib="webworker" />

import { respond } from '@/lib/shell';

declare const SHELL_MANIFEST: { urls: string[]; version: string };

declare const self: ServiceWorkerGlobalScope;

const PREFIX = 'shell-';

const { urls, version } = SHELL_MANIFEST;

const name = `${PREFIX}${version}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(name);

      await cache.addAll(urls);

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();

      await Promise.all(
        names
          .filter((other) => other.startsWith(PREFIX) && other !== name)
          .map(async (other) => caches.delete(other))
      );
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request;

  const { origin, pathname } = new URL(url);

  if (
    method === 'GET' &&
    origin === location.origin &&
    !pathname.startsWith('/api/')
  ) {
    event.respondWith(
      (async () =>
        respond(event.request, { cache: await caches.open(name), fetch }))()
    );
  }
});
