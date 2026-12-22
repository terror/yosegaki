import { createAnimal } from '@/lib/animal';
import type { RemoteCursor } from '@/lib/session';
import { settings } from '@/lib/settings';
import { still } from '@/lib/still';
import { type Extension, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';

const CLEARANCE = 18;

const FLAG_WIDTH = 140;

const GLIDE_LINES = 1.5;

const GLIDE_WIDTH = 240;

const LEAN_WIDTH = 90;

const REACH = 14;

const TYPING_WIDTH = 32;

type Place = {
  crowded: boolean;
  ending: boolean;
  flipped: boolean;
  height: number;
  left: number;
  starting: boolean;
  top: number;
};

type Flag = 'after' | 'before' | 'left' | 'right';

type Lean = 'left' | 'none' | 'right';

type Motion = 'glide' | 'land' | 'snap' | 'type';

export const setCursors = StateEffect.define<RemoteCursor[]>();

export function chooseLean(place: Place, others: Place[]): Lean {
  const [nearest] = others
    .filter(({ top }) => Math.abs(top - place.top) < place.height / 2)
    .map(({ left }) => left - place.left)
    .filter((across) => across !== 0 && Math.abs(across) < LEAN_WIDTH)
    .toSorted((a, b) => Math.abs(a) - Math.abs(b));

  if (nearest === undefined) {
    return 'none';
  }

  return nearest > 0 ? 'right' : 'left';
}

export function chooseMotion(
  from: Place | undefined,
  to: Place,
  moved: boolean
): Motion {
  if (!moved) {
    return 'snap';
  }

  if (!from) {
    return 'land';
  }

  const across = Math.abs(to.left - from.left);
  const down = Math.abs(to.top - from.top);

  if (down < 1 && across <= TYPING_WIDTH) {
    return 'type';
  }

  return down <= to.height * GLIDE_LINES && across <= GLIDE_WIDTH
    ? 'glide'
    : 'land';
}

export function chooseFlag({
  crowded,
  ending,
  flipped,
  starting,
}: Place): Flag {
  if (flipped) {
    return 'left';
  }

  if (crowded && ending) {
    return 'after';
  }

  return crowded && starting ? 'before' : 'right';
}

function createElement(className: string): HTMLElement {
  const element = document.createElement('div');

  element.className = className;

  return element;
}

function locate(view: EditorView, head: number): Place | undefined {
  const caret = view.coordsAtPos(head, 1);

  if (!caret) {
    return undefined;
  }

  const { scrollDOM } = view;

  const line = view.state.doc.lineAt(head);

  const bounds = scrollDOM.getBoundingClientRect();

  const above = view.coordsAtPos(
    view.posAtCoords({ x: caret.left, y: caret.top - CLEARANCE / 2 }, false)
  );

  return {
    crowded:
      above !== null &&
      above.bottom <= caret.top + 1 &&
      above.bottom > caret.top - CLEARANCE &&
      Math.abs(above.left - caret.left) < REACH,
    ending: line.to === head,
    flipped: caret.left > bounds.right - FLAG_WIDTH,
    height: caret.bottom - caret.top,
    left: caret.left - bounds.left + scrollDOM.scrollLeft,
    starting: line.from === head && caret.left - bounds.left > FLAG_WIDTH,
    top: caret.top - bounds.top + scrollDOM.scrollTop,
  };
}

class Caret {
  readonly dom = createElement('cm-caret');

  private readonly figure = createElement('cm-caret-figure');

  private readonly flag = createElement('cm-caret-flag');

  private look = '';

  private place: Place | undefined;

  private settled = false;

  constructor() {
    this.dom.append(createElement('cm-caret-line'), this.figure, this.flag);
  }

  draw({ animal, color, name, resting }: RemoteCursor): void {
    const { dataset } = this.dom;

    if (this.look !== animal) {
      this.look = animal;
      this.figure.replaceChildren(createAnimal(animal));
    }

    dataset.mood = resting ? 'dozing' : 'awake';
    dataset.person = color;

    this.flag.textContent = name;
  }

  lean(lean: Lean): void {
    this.dom.dataset.lean = lean;
  }

  private land(): void {
    const { classList } = this.dom;

    classList.remove('cm-caret-landing');

    this.dom.getBoundingClientRect();

    classList.add('cm-caret-landing');
  }

  move(place: Place | undefined, moved: boolean): void {
    const { place: previous } = this;

    this.place = place;

    this.dom.hidden = !place;

    if (!place) {
      return;
    }

    const motion = chooseMotion(previous, place, moved || !this.settled);

    this.settled = true;

    const { dataset, style } = this.dom;

    dataset.motion = motion;

    dataset.crowded = String(place.crowded);
    dataset.flag = chooseFlag(place);

    if (previous && moved && place.left !== previous.left) {
      style.setProperty('--look-x', place.left > previous.left ? '1' : '-1');
    }

    style.setProperty('--caret-height', `${place.height}px`);

    style.transform = `translate(${place.left}px, ${place.top}px)`;

    if (motion === 'land') {
      this.land();
    }
  }
}

function decorate(cursors: RemoteCursor[]): DecorationSet {
  return Decoration.set(
    cursors
      .filter(({ anchor, head }) => anchor !== head)
      .map(({ anchor, color, head }) =>
        Decoration.mark({
          attributes: {
            style: `background-color: var(--person-${color}-tint)`,
          },
        }).range(Math.min(anchor, head), Math.max(anchor, head))
      ),
    true
  );
}

const field = StateField.define<RemoteCursor[]>({
  create: () => [],
  provide: (field) =>
    EditorView.decorations.compute([field], (state) =>
      decorate(state.field(field))
    ),
  update(cursors, transaction) {
    const effect = transaction.effects.findLast((effect) =>
      effect.is(setCursors)
    );

    if (effect) {
      const { length } = transaction.newDoc;

      return effect.value.map((cursor) => ({
        ...cursor,
        anchor: Math.min(cursor.anchor, length),
        head: Math.min(cursor.head, length),
      }));
    }

    if (!transaction.docChanged) {
      return cursors;
    }

    return cursors.map((cursor) => ({
      ...cursor,
      anchor: transaction.changes.mapPos(cursor.anchor),
      head: transaction.changes.mapPos(cursor.head),
    }));
  },
});

class Carets implements PluginValue {
  private readonly carets = new Map<string, Caret>();

  private readonly dom = createElement('cm-carets');

  private readonly listening = new AbortController();

  private readonly moved = new Set<string>();

  constructor(view: EditorView) {
    this.dom.ariaHidden = 'true';

    view.scrollDOM.append(this.dom);

    const { signal } = this.listening;

    const refresh = () => {
      this.schedule(view);
    };

    signal.addEventListener('abort', settings.subscribe(refresh));

    const settle = () => void document.fonts.ready.then(refresh);

    document.fonts.addEventListener('loading', settle, { signal });

    refresh();
    settle();
  }

  destroy(): void {
    this.listening.abort();
    this.dom.remove();
  }

  private draw(places: [RemoteCursor, Place | undefined][]): void {
    const peers = new Set(places.map(([{ peer }]) => peer));

    for (const [peer, caret] of this.carets) {
      if (!peers.has(peer)) {
        caret.dom.remove();
        this.carets.delete(peer);
      }
    }

    for (const [cursor, place] of places) {
      const { peer } = cursor;

      const caret = this.carets.get(peer) ?? new Caret();

      if (!this.carets.has(peer)) {
        this.carets.set(peer, caret);
        this.dom.append(caret.dom);
      }

      caret.draw(cursor);
      caret.move(place, this.moved.has(peer));

      if (place) {
        caret.lean(
          chooseLean(
            place,
            places.flatMap(([other, place]) =>
              place && other.peer !== peer ? [place] : []
            )
          )
        );
      }
    }

    this.moved.clear();
  }

  private schedule(view: EditorView): void {
    view.requestMeasure({
      key: this,
      read: (view) =>
        view.state
          .field(field)
          .map((cursor): [RemoteCursor, Place | undefined] => [
            cursor,
            locate(view, cursor.head),
          ]),
      write: (places) => {
        this.draw(places);
      },
    });
  }

  update({
    docChanged,
    geometryChanged,
    startState,
    state,
    view,
    viewportChanged,
  }: ViewUpdate): void {
    const before = startState.field(field);
    const after = state.field(field);

    for (const { key, peer } of after) {
      const previous = before.find((cursor) => cursor.peer === peer);

      if (previous && previous.key !== key) {
        this.moved.add(peer);
      }
    }

    if (before !== after || docChanged || geometryChanged || viewportChanged) {
      this.schedule(view);
    }
  }
}

const theme = EditorView.baseTheme({
  '.cm-caret': {
    '&[data-crowded="true"] .cm-caret-figure': {
      clipPath: 'inset(-8px -4px 9px)',
      transform: 'translateY(6px) scale(0.8)',
    },
    '&[data-flag="after"] .cm-caret-flag': {
      left: '7px',
      top: 'calc((var(--caret-height) - var(--text-flag--line-height)) / 2)',
    },
    '&[data-flag="before"] .cm-caret-flag': {
      left: 'auto',
      right: '7px',
      top: 'calc((var(--caret-height) - var(--text-flag--line-height)) / 2)',
      transformOrigin: '100% 50%',
    },
    '&[data-flag="left"] .cm-caret-flag': {
      left: 'auto',
      right: '13px',
      transformOrigin: '100% 70%',
    },
    '&[data-lean="left"] .cm-caret-figure': { rotate: '-12deg' },
    '&[data-lean="right"] .cm-caret-figure': { rotate: '12deg' },
    '&[data-mood="dozing"] .cm-caret-line': { opacity: '0.4' },
    '&[data-motion="glide"]': {
      transition: 'transform 400ms var(--ease-glide)',
    },
    '&[data-motion="type"]': { transition: 'transform 90ms linear' },
    left: '0',
    position: 'absolute',
    top: '0',
  },
  '.cm-caret-figure': {
    '&:hover ~ .cm-caret-flag': { opacity: '1', scale: '1' },
    height: '20px',
    left: '-10px',
    pointerEvents: 'auto',
    position: 'absolute',
    top: '-18px',
    transformOrigin: '50% 100%',
    transition:
      'rotate 450ms var(--ease-pop), transform 250ms var(--ease-glide)',
    width: '20px',
  },
  '.cm-caret-flag': {
    backgroundColor: 'var(--person)',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--person-foreground)',
    fontFamily: 'var(--font-sans)',
    fontSize: 'var(--text-flag)',
    fontWeight: '500',
    left: '13px',
    letterSpacing: '0',
    lineHeight: 'var(--text-flag--line-height)',
    opacity: '0',
    padding: '0 6px',
    position: 'absolute',
    scale: '0.8',
    top: '-19px',
    transformOrigin: '0 70%',
    transition: 'opacity 160ms ease-out, scale 450ms var(--ease-pop)',
    whiteSpace: 'nowrap',
  },
  '.cm-caret-landing': {
    '& .a-open': { animation: 'animal-blink 160ms 500ms ease-in-out' },
    '& .cm-caret-figure .animal': {
      animation: 'caret-land 500ms var(--ease-pop) backwards',
    },
    '& .cm-caret-flag': { animation: 'person-flag 1.9s ease-in' },
  },
  '.cm-caret-line': {
    backgroundColor: 'var(--person)',
    borderRadius: '1px',
    height: 'var(--caret-height)',
    left: '-1px',
    position: 'absolute',
    transition: 'opacity 500ms ease-out',
    width: '2px',
  },
  '.cm-carets': {
    left: '0',
    pointerEvents: 'none',
    position: 'absolute',
    top: '0',
    zIndex: '5',
  },
  '@keyframes caret-land': {
    from: { transform: 'translateY(60%) scale(0.3)' },
  },
  '@keyframes person-flag': {
    '0%, 85%': { opacity: '1', scale: '1' },
    '100%': { opacity: '0', scale: '1' },
  },
  ...still({
    '.cm-caret': { transition: 'none !important' },
    '.cm-caret-figure': { transition: 'none' },
    '.cm-caret-landing .a-open': { animation: 'none' },
    '.cm-caret-landing .cm-caret-figure .animal': { animation: 'none' },
  }),
});

export const cursors: Extension = [field, ViewPlugin.fromClass(Carets), theme];
