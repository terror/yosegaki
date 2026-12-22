import { createMenu, menuTheme } from '@/lib/selection-menu';
import { hasCommandModifier } from '@/lib/shortcuts';
import { syntaxTree } from '@codemirror/language';
import { type EditorState, StateField } from '@codemirror/state';
import { EditorView, showTooltip, type Tooltip } from '@codemirror/view';

const PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function linkAt(
  state: EditorState,
  position: number
): string | undefined {
  for (
    let node = syntaxTree(state).resolveInner(position, 1);
    ;
    node = node.parent
  ) {
    const url = node.name === 'URL' ? node : node.getChild('URL');

    if (url && ['Autolink', 'Link', 'URL'].includes(node.name)) {
      const text = state.sliceDoc(url.from, url.to);

      const href = text.startsWith('www.') ? `https://${text}` : text;

      return URL.canParse(href) && PROTOCOLS.has(new URL(href).protocol)
        ? href
        : undefined;
    }

    if (!node.parent) {
      return undefined;
    }
  }
}

function openLinkAt(event: MouseEvent, view: EditorView): boolean {
  const position = view.posAtCoords(event);

  const link = position === null ? undefined : linkAt(view.state, position);

  if (!link) {
    return false;
  }

  openLink(link);

  return true;
}

function openLink(link: string): void {
  window.open(link, '_blank', 'noopener,noreferrer');
}

const menu = StateField.define<Tooltip | null>({
  create: () => null,
  provide: (field) => showTooltip.from(field),
  update(value, { docChanged, selection, state }) {
    if (docChanged || state.readOnly) {
      return null;
    }

    if (!selection) {
      return value;
    }

    const { empty, head } = selection.main;

    const link = empty ? linkAt(state, head) : undefined;

    return link
      ? {
          create: () =>
            createMenu([
              {
                label: 'Open link',
                run: () => {
                  openLink(link);
                },
              },
            ]),
          pos: head,
        }
      : null;
  },
});

export const links = [
  EditorView.domEventHandlers({
    click: (event, view) =>
      view.state.readOnly &&
      view.state.selection.main.empty &&
      openLinkAt(event, view),
    mousedown: (event, view) =>
      event.button === 0 &&
      !view.state.readOnly &&
      hasCommandModifier(event) &&
      openLinkAt(event, view),
  }),
  menu,
  menuTheme,
];
