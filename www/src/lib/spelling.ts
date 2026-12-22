import { settings } from '@/lib/settings';
import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';

export const spelling: Extension = [
  EditorView.contentAttributes.of(() => ({
    spellcheck: String(settings.getSnapshot().spelling),
  })),
  ViewPlugin.define((view) => ({
    destroy: settings.subscribe(() => {
      view.dispatch({});
      view.requestMeasure();
    }),
  })),
];
