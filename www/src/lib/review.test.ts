import type { Person } from '@/lib/person';
import { commentSpan, Review } from '@/lib/review';
import { waitFor } from '@testing-library/react';
import { expect, test } from 'bun:test';
import { LoroDoc } from 'loro-crdt';

const bar: Person = { animal: 'otter', color: 'green', name: 'bar' };

const foo: Person = { animal: 'otter', color: 'blue', name: 'foo' };

function create(person: Person, source: LoroDoc | string) {
  const doc = typeof source === 'string' ? new LoroDoc() : source.fork();

  if (typeof source === 'string') {
    doc.getText('text').insert(0, source);
    doc.commit();
  }

  const sent: Uint8Array[] = [];

  const review = new Review(
    doc,
    () => person,
    (update) => sent.push(update)
  );

  return {
    doc,
    edit(from: number, length: number, insert: string) {
      doc.getText('text').delete(from, length);
      doc.getText('text').insert(from, insert);
      doc.commit();
    },
    pull(other: LoroDoc) {
      doc.import(other.export({ from: doc.oplogVersion(), mode: 'update' }));
    },
    review,
    sent,
    text: () => doc.getText('text').toString(),
  };
}

test.each([
  ['foo bar', 0, 4, [0, 3]],
  ['foo bar', 7, 4, [4, 7]],
  ['foo\n  bar', 6, 6, [6, 9]],
  ['foo\n\nbar', 4, 4, [0, 3]],
  ['\n\nfoo\nbar', 0, 0, [2, 5]],
  ['foo', 3, 3, [0, 3]],
  [' \n', 0, 0, undefined],
  ['', 0, 0, undefined],
])('%p %p %p', (source, anchor, head, expected) => {
  expect(commentSpan(source, anchor, head)).toEqual(
    expected && { from: expected[0], to: expected[1] }
  );
});

test('comments follow their text', async () => {
  const author = create(foo, 'foo bar😀 baz');

  const { doc, review } = author;

  review.compose(4, 9);

  expect(review.getSnapshot().composing).toEqual({
    from: 4,
    quote: 'bar😀',
    to: 9,
  });

  review.comment('bob');

  const spans = () =>
    review.getSnapshot().comments.map(({ from, to }) => [from, to]);

  await waitFor(() => {
    expect(review.getSnapshot()).toMatchObject({
      comments: [
        {
          author: foo,
          body: 'bob',
          from: 4,
          quote: 'bar😀',
          replies: [],
          resolved: false,
          to: 9,
        },
      ],
      composing: undefined,
    });
  });

  author.edit(9, 0, 'x');
  author.edit(0, 0, 'xx');

  await waitFor(() => {
    expect(spans()).toEqual([[6, 11]]);
  });

  const { active } = review.getSnapshot();

  const other = create(bar, doc);

  other.review.reply(active!, 'baz');
  other.review.setResolved(active!, true);

  doc.import(other.doc.export({ from: doc.oplogVersion(), mode: 'update' }));

  await waitFor(() => {
    expect(review.getSnapshot().comments).toMatchObject([
      { body: 'bob', replies: [{ author: bar, body: 'baz' }], resolved: true },
    ]);
  });

  author.edit(5, 7, '');

  await waitFor(() => {
    expect(spans()).toEqual([[5, 5]]);
  });
});

test('suggestions merge with other edits', async () => {
  const author = create(foo, 'foo bar');

  author.review.suggest();

  const { draft } = author.review.getSnapshot();

  draft!.text.delete(4, 3);
  draft!.text.insert(4, 'baz');
  draft!.doc.commit();

  author.edit(0, 0, 'x ');

  expect(draft!.text.toString()).toBe('x foo baz');

  await waitFor(() => {
    expect(draft!.getSnapshot().hunks).toEqual([
      { from: 6, insert: 'baz', removed: 'bar', to: 9 },
    ]);
  });

  author.review.submit('bob');

  expect(author.text()).toBe('x foo bar');
  expect(author.review.getSnapshot().draft).toBeUndefined();

  const reviewer = create(bar, author.doc);

  reviewer.edit(0, 2, '');

  await waitFor(() => {
    expect(reviewer.review.getSnapshot().suggestions).toMatchObject([
      {
        author: foo,
        hunks: [{ from: 4, insert: 'baz', removed: 'bar', to: 7 }],
        note: 'bob',
      },
    ]);
  });

  const [{ id }] = reviewer.review.getSnapshot().suggestions;

  author.review.accept(id);
  reviewer.review.accept(id);

  expect(author.sent).toHaveLength(1);

  reviewer.pull(author.doc);
  author.pull(reviewer.doc);

  expect(author.text()).toBe('foo baz');
  expect(reviewer.text()).toBe('foo baz');

  await waitFor(() => {
    expect(reviewer.review.getSnapshot().suggestions).toEqual([]);
  });
});

test('empty drafts are not sent', () => {
  const { doc, review } = create(foo, 'foo');

  review.suggest();
  review.submit('bar');

  expect(doc.getMap('suggestions').toJSON()).toEqual({});
});

test('invalid suggestions change nothing', async () => {
  const { doc, review } = create(foo, 'foo');

  doc.getMap('suggestions').set('bar', {
    author: foo,
    note: '',
    timestamp: 0,
    update: Uint8Array.of(0),
  });

  doc.commit();

  await waitFor(() => {
    expect(review.getSnapshot().suggestions).toMatchObject([
      { hunks: [], id: 'bar' },
    ]);
  });
});
