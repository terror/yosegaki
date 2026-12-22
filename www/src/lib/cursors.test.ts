import {
  chooseFlag,
  chooseLean,
  chooseMotion,
  cursors,
  setCursors,
} from '@/lib/cursors';
import type { RemoteCursor } from '@/lib/session';
import { EditorView } from '@codemirror/view';
import { waitFor } from '@testing-library/react';
import { expect, test } from 'bun:test';

const place = {
  crowded: false,
  ending: false,
  flipped: false,
  height: 20,
  left: 100,
  starting: false,
  top: 100,
};

test.each([
  ['snap', place, { ...place, left: 110 }, false],
  ['land', undefined, place, true],
  ['type', place, { ...place, left: 110 }, true],
  ['glide', place, { ...place, left: 200 }, true],
  ['glide', place, { ...place, top: 128 }, true],
  ['land', place, { ...place, left: 500 }, true],
  ['land', place, { ...place, top: 200 }, true],
] as const)('carets %s', (motion, from, to, moved) => {
  expect(chooseMotion(from, to, moved)).toBe(motion);
});

test.each([
  ['right', place],
  ['right', { ...place, ending: true }],
  ['left', { ...place, crowded: true, flipped: true }],
  ['after', { ...place, crowded: true, ending: true }],
  ['before', { ...place, crowded: true, starting: true }],
] as const)('names go %s', (flag, place) => {
  expect(chooseFlag(place)).toBe(flag);
});

test.each([
  ['none', []],
  ['none', [place]],
  ['none', [{ ...place, left: 190 }]],
  ['none', [{ ...place, left: 120, top: 128 }]],
  ['left', [{ ...place, left: 20 }]],
  [
    'right',
    [
      { ...place, left: 20 },
      { ...place, left: 120 },
    ],
  ],
] as const)('carets lean %s', (lean, others) => {
  expect(chooseLean(place, [...others])).toBe(lean);
});

test('each person keeps one caret', async () => {
  const view = new EditorView({
    doc: 'foo',
    extensions: cursors,
    parent: document.body,
  });

  const carets = () => [...view.dom.querySelectorAll('.cm-caret')];

  const show = (...cursors: RemoteCursor[]) => {
    view.dispatch({ effects: setCursors.of(cursors) });
  };

  const bar: RemoteCursor = {
    anchor: 0,
    animal: 'owl',
    color: 'green',
    head: 0,
    key: 'foo',
    name: 'bar',
    peer: '0',
    resting: false,
  };

  show(bar, { ...bar, peer: '1' });

  await waitFor(() => {
    expect(carets().length).toBe(2);
  });

  const [, caret] = carets();

  show({ ...bar, name: 'baz', peer: '1', resting: true });

  await waitFor(() => {
    expect(carets()).toEqual([caret]);
  });

  expect(caret.textContent).toBe('baz');
  expect(caret.getAttribute('data-mood')).toBe('dozing');

  view.destroy();
});
