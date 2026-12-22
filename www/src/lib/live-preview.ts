import { ownImage } from '@/lib/images';
import { still } from '@/lib/still';
import { placeAt } from '@/lib/table-layout';
import { syntaxTree } from '@codemirror/language';
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import type { SyntaxNodeRef } from '@lezer/common';

const TASK = /^([\s>]*(?:[-*+]|\d+[.)])\s+\[)([ xX])\]/;

const released = StateEffect.define();

class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  override toDOM(): HTMLElement {
    const bullet = document.createElement('span');

    bullet.className = 'cm-list-mark';
    bullet.textContent = '•';

    return bullet;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(private readonly checked: boolean) {
    super();
  }

  override eq(other: CheckboxWidget): boolean {
    return this.checked === other.checked;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  override toDOM(view: EditorView): HTMLElement {
    const mark = document.createElement('span');

    mark.className = 'cm-list-mark';

    const checkbox = document.createElement('input');

    checkbox.ariaLabel = 'Done';
    checkbox.checked = this.checked;
    checkbox.className = 'cm-checkbox';
    checkbox.type = 'checkbox';

    checkbox.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });

    checkbox.addEventListener('click', (event) => {
      if (view.state.readOnly) {
        event.preventDefault();
      } else {
        toggleTask(view, view.posAtDOM(mark));
      }
    });

    mark.append(checkbox);

    return mark;
  }

  override updateDOM(dom: HTMLElement): boolean {
    dom.querySelector('input')!.checked = this.checked;

    return true;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    private readonly alt: string,
    private readonly source: string
  ) {
    super();
  }

  override eq(other: ImageWidget): boolean {
    return this.alt === other.alt && this.source === other.source;
  }

  override ignoreEvent(): boolean {
    return false;
  }

  override toDOM(view: EditorView): HTMLElement {
    const image = document.createElement('img');

    image.alt = this.alt;
    image.className = 'cm-image';
    image.draggable = false;
    image.src = this.source;

    image.addEventListener('load', () => {
      view.requestMeasure();
    });

    return image;
  }
}

function toggleTask(view: EditorView, position: number): void {
  const line = view.state.doc.lineAt(position);

  const task = TASK.exec(line.text);

  if (task) {
    const from = line.from + task[1].length;

    view.dispatch({
      changes: { from, insert: task[2] === ' ' ? 'x' : ' ', to: from + 1 },
      userEvent: 'input',
    });
  }
}

function decorate(
  state: EditorState,
  viewport: { from: number; to: number },
  focused: boolean
): DecorationSet {
  const { doc, selection } = state;

  const decorations: Range<Decoration>[] = [];

  const isSelected = (from: number, to: number) =>
    focused &&
    !state.readOnly &&
    selection.ranges.some((range) => range.from <= to && range.to >= from);

  const isActive = (position: number) => {
    const { from, to } =
      placeAt(state, position)?.cell.content ?? doc.lineAt(position);
    return isSelected(from, to);
  };

  const skipSpaces = (position: number) => {
    const { from, text } = doc.lineAt(position);
    return position + /^\s*/.exec(text.slice(position - from))![0].length;
  };

  const hide = (from: number, to: number) => {
    if (from < to && to <= doc.lineAt(from).to && !isActive(from)) {
      decorations.push(Decoration.replace({}).range(from, to));
    }
  };

  const mark = (className: string, from: number, to: number) => {
    if (from < to) {
      decorations.push(Decoration.mark({ class: className }).range(from, to));
    }
  };

  const styleLines = (className: string, node: SyntaxNodeRef) => {
    const first = doc.lineAt(node.from).number;
    const last = doc.lineAt(node.to).number;

    const start = doc.lineAt(Math.max(node.from, viewport.from)).number;
    const end = doc.lineAt(Math.min(node.to, viewport.to)).number;

    for (let number = start; number <= end; number++) {
      const names = [
        className,
        number === first && `${className}-first`,
        number === last && `${className}-last`,
      ];

      decorations.push(
        Decoration.line({ class: names.filter(Boolean).join(' ') }).range(
          doc.line(number).from
        )
      );
    }
  };

  const decorateListMark = ({ from, node, to }: SyntaxNodeRef) => {
    const line = doc.lineAt(from);

    if (doc.sliceString(line.from, from).trim()) {
      return;
    }

    let depth = 0;

    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.name === 'ListItem') {
        depth += 1;
      }
    }

    decorations.push(
      Decoration.line({
        attributes: { style: `--depth: ${depth}` },
        class: 'cm-list',
      }).range(line.from)
    );

    mark('cm-list-indent', line.from, from);

    const task = node.nextSibling?.getChild('TaskMarker');

    const end = skipSpaces(task ? task.to : to);

    const ordered = node.parent?.parent?.name === 'OrderedList';

    if (isSelected(line.from, end - 1) || (ordered && !task)) {
      mark('cm-list-mark', from, end);
      return;
    }

    const widget = task
      ? new CheckboxWidget(doc.sliceString(task.from + 1, task.to - 1) !== ' ')
      : new BulletWidget();

    decorations.push(Decoration.replace({ widget }).range(from, end));
  };

  const decorateImage = ({ from, node, to }: SyntaxNodeRef) => {
    const url = node.getChild('URL');

    const source = url && ownImage(doc.sliceString(url.from, url.to));

    if (!source || to > doc.lineAt(from).to) {
      return true;
    }

    const [open, close] = node.getChildren('LinkMark');

    const widget = new ImageWidget(
      doc.sliceString(open.to, close.from),
      source
    );

    decorations.push(
      isActive(from)
        ? Decoration.widget({ side: 1, widget }).range(to)
        : Decoration.replace({ widget }).range(from, to)
    );

    return false;
  };

  syntaxTree(state).iterate({
    enter(node) {
      const { from, name, to } = node;

      const parent = node.node.parent;

      switch (name) {
        case 'ATXHeading1':
        case 'ATXHeading2':
        case 'ATXHeading3':
        case 'ATXHeading4':
        case 'ATXHeading5':
        case 'ATXHeading6':
          styleLines(`cm-heading-${name.at(-1)}`, node);
          break;
        case 'Blockquote':
          styleLines('cm-quote', node);
          break;
        case 'CodeBlock':
        case 'FencedCode':
          styleLines('cm-code-block', node);
          break;
        case 'CodeInfo':
          mark('cm-code-info', from, to);
          break;
        case 'CodeMark':
          if (
            parent?.name === 'FencedCode' &&
            to === doc.lineAt(from).to &&
            !isActive(from)
          ) {
            styleLines('cm-code-fence', node);
          }

          hide(from, to);
          break;
        case 'EmphasisMark':
        case 'StrikethroughMark':
          hide(from, to);
          break;
        case 'Escape':
          if (doc.sliceString(from + 1, to) === '|' && placeAt(state, from)) {
            decorations.push(Decoration.replace({}).range(from, from + 1));
          } else {
            hide(from, from + 1);
          }
          break;
        case 'HeaderMark':
          if (from === parent?.from) {
            const end = skipSpaces(to);

            if (end < doc.lineAt(from).to) {
              hide(from, end);
            }
          } else {
            hide(from, to);
          }
          break;
        case 'HorizontalRule':
          if (!isActive(from)) {
            styleLines('cm-rule', node);
            hide(from, to);
          }
          break;
        case 'Image':
          return decorateImage(node);
        case 'InlineCode':
          mark('cm-code', from, to);
          break;
        case 'Link': {
          const marks = node.node.getChildren('LinkMark');

          if (node.node.getChild('URL') && marks.length > 1) {
            hide(marks[0].from, marks[0].to);
            hide(marks[1].from, to);
          }
          break;
        }
        case 'LinkMark':
          if (parent?.name === 'Autolink') {
            hide(from, to);
          }
          break;
        case 'ListMark':
          decorateListMark(node);
          break;
        case 'QuoteMark':
          hide(from, Math.min(to + 1, skipSpaces(to)));
          break;
        case 'Table':
          if (!placeAt(state, from)) {
            styleLines('cm-table-source', node);
          }
          break;
        default:
          break;
      }

      return true;
    },
    from: viewport.from,
    to: viewport.to,
  });

  return Decoration.set(decorations, true);
}

class LivePreview {
  decorations: DecorationSet;

  private pressed = false;

  constructor(private readonly view: EditorView) {
    this.decorations = decorate(view.state, view.viewport, view.hasFocus);

    document.addEventListener('dragend', this.release);
    document.addEventListener('mouseup', this.release);
  }

  destroy(): void {
    document.removeEventListener('dragend', this.release);
    document.removeEventListener('mouseup', this.release);
  }

  press(): void {
    this.pressed = true;
  }

  private readonly release = (): void => {
    if (this.pressed) {
      this.pressed = false;
      this.view.dispatch({ effects: released.of(null) });
    }
  };

  update(update: ViewUpdate): void {
    const parsed = syntaxTree(update.startState) !== syntaxTree(update.state);

    const settled = update.transactions.some((transaction) =>
      transaction.effects.some((effect) => effect.is(released))
    );

    const moved = update.selectionSet || update.focusChanged;

    if (
      update.docChanged ||
      update.viewportChanged ||
      parsed ||
      settled ||
      (moved && !this.pressed)
    ) {
      this.decorations = decorate(
        update.state,
        update.view.viewport,
        update.view.hasFocus
      );
    }
  }
}

const plugin = ViewPlugin.fromClass(LivePreview, {
  decorations: ({ decorations }) => decorations,
  eventHandlers: {
    mousedown(event) {
      if (event.button === 0) {
        this.press();
      }
    },
  },
});

const theme = EditorView.baseTheme({
  '.cm-checkbox': {
    '&:checked': {
      backgroundColor: 'var(--primary)',
      borderColor: 'var(--primary)',
    },
    '&:active': { scale: '0.85', transitionDuration: '80ms' },
    '&:checked::after': { opacity: '1', transform: 'rotate(45deg)' },
    '&::after': {
      borderColor: 'var(--primary-foreground)',
      borderStyle: 'solid',
      borderWidth: '0 1.75px 1.75px 0',
      content: '""',
      height: '9px',
      left: '5px',
      opacity: '0',
      position: 'absolute',
      top: '1.5px',
      transform: 'rotate(45deg) scale(0.2)',
      transition: 'opacity 100ms, transform 450ms var(--ease-pop)',
      width: '4.5px',
    },
    appearance: 'none',
    border: '1.5px solid var(--input)',
    borderRadius: '5px',
    boxSizing: 'border-box',
    cursor: 'pointer',
    height: '18px',
    margin: '0',
    position: 'relative',
    transition:
      'background-color 120ms, border-color 120ms, scale 450ms var(--ease-pop)',
    verticalAlign: '-3px',
    width: '18px',
  },
  '.cm-code': {
    backgroundColor: 'var(--muted)',
    borderRadius: '5px',
    padding: '2px 4px',
  },
  '.cm-code-block': {
    '&.cm-line': { padding: '0 16px' },
    backgroundColor: 'var(--muted)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.875em',
    fontVariantLigatures: 'none',
  },
  '.cm-code-fence': { lineHeight: '12px' },
  '.cm-code-info': {
    color: 'var(--muted-foreground)',
    fontSize: 'var(--text-caption)',
  },
  '.cm-code-block-first': {
    borderRadius: 'var(--radius-md) var(--radius-md) 0 0',
  },
  '.cm-code-block-last': {
    borderRadius: '0 0 var(--radius-md) var(--radius-md)',
  },
  '.cm-heading-1': {
    fontSize: 'calc(var(--editor-title) * var(--editor-scale))',
    letterSpacing: 'var(--text-title--letter-spacing)',
    lineHeight: '1.25',
  },
  '.cm-heading-2': {
    '&.cm-line': { paddingTop: '8px' },
    fontSize: 'calc(var(--text-heading) * var(--editor-scale))',
    letterSpacing: 'var(--text-heading--letter-spacing)',
    lineHeight: 'calc(var(--text-heading--line-height) * var(--editor-scale))',
  },
  '.cm-heading-3': {
    '&.cm-line': { paddingTop: '4px' },
    fontSize: 'calc(1.1875rem * var(--editor-scale))',
  },
  '.cm-image': {
    borderRadius: 'var(--radius-md)',
    display: 'block',
    margin: '4px 0',
    maxHeight: '70vh',
    maxWidth: '100%',
  },
  '.cm-list': {
    '&.cm-line': { paddingLeft: 'calc(var(--depth) * 28px)' },
    textIndent: 'calc(var(--depth) * -28px)',
  },
  '.cm-list-indent': {
    display: 'inline-block',
    overflow: 'hidden',
    textIndent: '0',
    verticalAlign: 'top',
    whiteSpace: 'pre',
    width: 'calc((var(--depth) - 1) * 28px)',
  },
  '.cm-list-mark': {
    color: 'var(--muted-foreground)',
    display: 'inline-block',
    minWidth: '28px',
    textIndent: '0',
    whiteSpace: 'pre',
  },
  '.cm-quote': {
    '&.cm-line': { paddingLeft: '20px' },
    boxShadow: 'inset 2px 0 0 var(--border)',
    color: 'var(--muted-foreground)',
  },
  '.cm-rule': {
    backgroundImage: 'linear-gradient(var(--border), var(--border))',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
    backgroundSize: '100% 1px',
  },
  '.cm-table-source': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.875em',
  },
  ...still({
    '.cm-checkbox': {
      '&:active': { scale: '1' },
      '&::after': { transition: 'none' },
      transition: 'none',
    },
  }),
});

export const livePreview: Extension = [plugin, theme];
