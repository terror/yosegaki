import { embedImages, linkImages, ownImage } from '@/lib/images';
import { expect, spyOn, test } from 'bun:test';

test('only images on this server are shown', () => {
  expect(ownImage('/images/foo')).toBe('/images/foo');
  expect(ownImage('http://localhost/images/foo')).toBe('/images/foo');
  expect(ownImage('https://foo.com/images/foo')).toBeUndefined();
  expect(ownImage('//foo.com/images/foo')).toBeUndefined();
  expect(ownImage('/images/../foo')).toBeUndefined();
  expect(ownImage('/foo')).toBeUndefined();
});

test('exported images work elsewhere', async () => {
  expect(linkImages('![foo](/images/bar) /images/baz')).toBe(
    '![foo](http://localhost/images/bar) /images/baz'
  );

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (path: Parameters<typeof fetch>[0]) =>
        Promise.resolve(
          path === '/images/foo'
            ? new Response(new Blob(['foo'], { type: 'image/png' }))
            : new Response(null, { status: 404 })
        ),
      { preconnect: () => {} }
    )
  );

  expect(
    await embedImages(
      '<img src="/images/foo"><img src="/images/bar"><img src="https://baz">'
    )
  ).toBe(
    '<img src="data:image/png;base64,Zm9v"><img src="http://localhost/images/bar"><img src="https://baz">'
  );

  request.mockRestore();
});
