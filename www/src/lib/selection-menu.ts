import type { EditorState, Extension } from '@codemirror/state';
import { EditorView, showTooltip, type TooltipView } from '@codemirror/view';

type Item = {
  label: string;
  run: () => void;
};

export const menuTheme = EditorView.theme({
  '&:has(.cm-content:active) .cm-tooltip.cm-selection-menu': {
    visibility: 'hidden',
  },
  '&:not(.cm-focused) .cm-tooltip.cm-selection-menu': { display: 'none' },
  '.cm-selection-menu button': {
    '&:hover': { backgroundColor: 'var(--accent)' },
    background: 'none',
    border: '0',
    borderRadius: 'var(--radius-md)',
    color: 'inherit',
    cursor: 'pointer',
    font: '500 var(--text-ui) / 1 var(--font-sans)',
    padding: '9px 10px',
  },
  '.cm-tooltip.cm-selection-menu': {
    backgroundColor: 'var(--popover)',
    border: '0',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-popover)',
    color: 'var(--popover-foreground)',
    display: 'flex',
    marginTop: '6px',
    padding: '4px',
  },
});

export function createMenu(items: Item[]): TooltipView {
  const dom = document.createElement('div');

  dom.className = 'cm-selection-menu';

  for (const { label, run } of items) {
    const button = document.createElement('button');

    button.tabIndex = -1;
    button.textContent = label;
    button.type = 'button';

    button.addEventListener('mousedown', (event) => {
      event.preventDefault();
    });

    button.addEventListener('click', run);

    dom.append(button);
  }

  return { dom };
}

export function selectionMenu(items: Item[]): Extension {
  const create = () => createMenu(items);

  return [
    showTooltip.compute(['selection'], ({ selection }: EditorState) =>
      selection.main.empty ? null : { create, pos: selection.main.to }
    ),
    menuTheme,
  ];
}
