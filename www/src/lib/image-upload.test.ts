import { imageUpload, insertImages } from '@/lib/image-upload';
import { EditorView } from '@codemirror/view';
import { waitFor } from '@testing-library/react';
import { expect, spyOn, test } from 'bun:test';

test('images are uploaded and inserted', async () => {
  const response = Promise.withResolvers<Response>();

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => response.promise, { preconnect: () => {} })
  );

  const view = new EditorView({
    doc: 'foo',
    extensions: imageUpload('bar'),
    parent: document.body,
    selection: { anchor: 3 },
  });

  const image = new File(['baz'], 'b[a]z.gif', { type: 'image/gif' });

  expect(insertImages(view, [new File([], 'foo')])).toBe(false);
  expect(insertImages(view, [image])).toBe(true);

  expect(view.contentDOM.querySelector('[role=status]')?.textContent).toBe(
    'Adding image…'
  );

  view.dispatch({ changes: { from: 0, insert: 'bar\n' } });

  response.resolve(new Response('/images/foo'));

  await waitFor(() => {
    expect(view.state.doc.toString()).toBe(
      'bar\nfoo\n\n![b a z](/images/foo)\n'
    );
  });

  expect(view.state.selection.main.head).toBe(view.state.doc.length);
  expect(view.contentDOM.querySelector('[role=status]')).toBeNull();
  expect(request).toHaveBeenCalledWith('/api/images/bar', {
    body: image,
    method: 'POST',
  });

  view.destroy();
  request.mockRestore();
});

test('failed uploads are explained', async () => {
  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async () => Promise.resolve(new Response(null, { status: 507 })),
      { preconnect: () => {} }
    )
  );

  const log = spyOn(console, 'error').mockImplementation(() => {});

  const view = new EditorView({
    doc: 'foo',
    extensions: imageUpload('bar'),
    parent: document.body,
  });

  for (const [size, message] of [
    [1, 'This server is out of space for images.'],
    [10 * 1024 * 1024 + 1, 'That image is too large.'],
  ] as const) {
    insertImages(view, [
      new File([new Uint8Array(size)], 'baz', { type: 'image/gif' }),
    ]);

    await waitFor(() => {
      expect(
        [...view.contentDOM.querySelectorAll('[role=alert]')].map(
          ({ textContent }) => textContent
        )
      ).toContain(message);
    });
  }

  expect(request).toHaveBeenCalledTimes(1);
  expect(view.state.doc.toString()).toBe('foo');

  view.destroy();
  log.mockRestore();
  request.mockRestore();
});

test('photos are redrawn before they are uploaded', async () => {
  const sizes: number[][] = [];

  const drawn = new Blob(['foo']);

  const originals = { createImageBitmap, OffscreenCanvas };

  Object.assign(globalThis, {
    createImageBitmap: async () =>
      Promise.resolve({ close: () => {}, height: 1000, width: 5120 }),
    OffscreenCanvas: class {
      constructor(width: number, height: number) {
        sizes.push([width, height]);
      }

      convertToBlob = async ({ type }: { type: string }) => {
        expect(type).toBe('image/jpeg');
        return Promise.resolve(drawn);
      };

      getContext = () => ({ drawImage: () => {} });
    },
  });

  const request = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => Promise.resolve(new Response('/images/foo')), {
      preconnect: () => {},
    })
  );

  const view = new EditorView({ extensions: imageUpload('bar') });

  insertImages(view, [new File(['baz'], 'baz.jpg', { type: 'image/jpeg' })]);

  await waitFor(() => {
    expect(view.state.doc.toString()).toBe('![baz](/images/foo)\n');
  });

  expect(sizes).toEqual([[2560, 500]]);
  expect(request).toHaveBeenCalledWith('/api/images/bar', {
    body: drawn,
    method: 'POST',
  });

  view.destroy();
  request.mockRestore();
  Object.assign(globalThis, originals);
});
