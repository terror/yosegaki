const TIMEOUT = 3000;

type Dependencies = {
  cache: Pick<Cache, 'match'>;
  fetch: (request: Request) => Promise<Response>;
  timeout?: number;
};

export async function respond(
  request: Request,
  { cache, fetch, timeout = TIMEOUT }: Dependencies
): Promise<Response> {
  if (request.mode !== 'navigate') {
    return (await cache.match(request, { ignoreVary: true })) ?? fetch(request);
  }

  const response = fetch(request);

  const fresh = await Promise.race([
    response.catch(() => undefined),
    new Promise<undefined>((resolve) => {
      setTimeout(resolve, timeout);
    }),
  ]);

  if (fresh && fresh.status < 500) {
    return fresh;
  }

  return (await cache.match('/', { ignoreVary: true })) ?? response;
}
