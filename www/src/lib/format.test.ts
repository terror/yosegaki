import {
  toggleBold,
  toggleChecklist,
  toggleHeading,
  toggleItalic,
  toggleList,
} from '@/lib/format';
import { EditorSelection, EditorState } from '@codemirror/state';
import { type Command, EditorView } from '@codemirror/view';
import { expect, test } from 'bun:test';

function parse(s: string) {
  const anchor = s.indexOf('|');
  const head = s.lastIndexOf('|');

  return {
    doc: s.replaceAll('|', ''),
    selection: EditorSelection.single(
      anchor,
      head === anchor ? anchor : head - 1
    ),
  };
}

function render({ doc, selection: { main } }: EditorState): string {
  const s = doc.toString();

  return main.empty
    ? `${s.slice(0, main.from)}|${s.slice(main.from)}`
    : `${s.slice(0, main.from)}|${s.slice(main.from, main.to)}|${s.slice(main.to)}`;
}

test.each<[Command, string, string]>([
  [toggleBold, '|foo| bar', '**|foo|** bar'],
  [toggleBold, '**|foo|** bar', '|foo| bar'],
  [toggleBold, 'f|oo bar', '**f|oo** bar'],
  [toggleBold, '**f|oo** bar', 'f|oo bar'],
  [toggleBold, '*|foo|*', '***|foo|***'],
  [toggleBold, '|', '**|**'],
  [toggleBold, '**|**', '|'],
  [toggleItalic, '**|foo|**', '***|foo|***'],
  [toggleItalic, '***|foo|***', '**|foo|**'],
  [toggleHeading, 'foo|', '# foo|'],
  [toggleHeading, '# foo|', '## foo|'],
  [toggleHeading, '### foo|', 'foo|'],
  [toggleHeading, '#### foo|', '# foo|'],
  [toggleList, '|foo\nbar|', '- |foo\n- bar|'],
  [toggleList, '- |foo\n- bar|', '|foo\nbar|'],
  [toggleList, '  - [x] foo|', '  - foo|'],
  [toggleChecklist, '|', '- [ ] |'],
  [toggleChecklist, '1. foo|', '- [ ] foo|'],
  [toggleChecklist, '- [x] foo|', 'foo|'],
])('%p %p', (command, before, after) => {
  const view = new EditorView({ state: EditorState.create(parse(before)) });

  command(view);

  expect(render(view.state)).toBe(after);
});
