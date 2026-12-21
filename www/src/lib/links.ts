import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

const MAC = /Mac|iP(?:ad|hone)/.test(navigator.userAgent);

const PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function hasCommandModifier(event: KeyboardEvent | MouseEvent) {
  return MAC
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

export const paletteShortcut = MAC ? '⌘K' : 'Ctrl K';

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

export const links = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || !hasCommandModifier(event)) {
      return false;
    }

    const position = view.posAtCoords(event);

    const link = position === null ? undefined : linkAt(view.state, position);

    if (!link) {
      return false;
    }

    window.open(link, '_blank', 'noopener,noreferrer');

    return true;
  },
});
