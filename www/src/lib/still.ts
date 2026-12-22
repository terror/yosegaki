import type { EditorView } from '@codemirror/view';

type Rules = Parameters<typeof EditorView.baseTheme>[0];

export function still(rules: Rules): Rules {
  return {
    ...Object.fromEntries(
      Object.entries(rules).map(([selector, rule]) => [
        `:root[data-motion="reduce"] & ${selector}`,
        rule,
      ])
    ),
    '@media (prefers-reduced-motion: reduce)': rules,
  };
}
