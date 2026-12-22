import { links } from '@/lib/links';
import { livePreview } from '@/lib/live-preview';
import { tableLayout } from '@/lib/table-layout';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const highlightStyle = HighlightStyle.define([
  { fontWeight: '600', tag: tags.heading },
  { fontWeight: '600', tag: tags.strong },
  { fontStyle: 'italic', tag: tags.emphasis },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], textDecoration: 'underline' },
  { fontFamily: 'var(--font-mono)', fontSize: '0.9em', tag: tags.monospace },
  {
    color: 'var(--muted-foreground)',
    fontWeight: '400',
    tag: [tags.contentSeparator, tags.processingInstruction, tags.quote],
  },
]);

const theme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    height: '100%',
    isolation: 'isolate',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': {
    caretColor: 'var(--foreground)',
    margin: '0 auto',
    maxWidth: 'calc(680px * var(--editor-scale))',
    padding: 'var(--editor-padding)',
  },
  '.cm-line': { padding: '0' },
  '.cm-placeholder': { color: 'var(--muted-foreground)' },
  '.cm-scroller': {
    fontFamily: 'var(--editor-font)',
    fontSize: 'calc(var(--text-body) * var(--editor-scale))',
    lineHeight: 'calc(var(--text-body--line-height) * var(--editor-scale))',
  },
});

export const appearance: Extension = [
  EditorState.lineSeparator.of('\n'),
  EditorView.lineWrapping,
  links,
  livePreview,
  markdown({
    base: markdownLanguage,
    completeHTMLTags: false,
    extensions: { remove: ['SetextHeading'] },
  }),
  syntaxHighlighting(highlightStyle),
  tableLayout,
  theme,
];
