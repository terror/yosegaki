import { placeAt } from '@/lib/table-layout';
import {
  type ChangeSpec,
  EditorSelection,
  type EditorState,
  type Line,
} from '@codemirror/state';
import type { Command, EditorView } from '@codemirror/view';

const HEADING = /^(#{1,6})(?:\s+|$)/;

const LIST_ITEM = /^(\s*)((?:[-*+]|\d+[.)])\s+(?:\[[ xX]\](?:\s+|$))?)?/;

const MAX_HEADING_LEVEL = 3;

function countStars(pattern: RegExp, s: string): number {
  return pattern.exec(s)![0].length;
}

function hasMark(mark: '*' | '**', stars: number): boolean {
  return mark === '*' ? stars % 2 === 1 : stars >= 2;
}

function selectedLines(state: EditorState): Line[] {
  const numbers = new Set(
    state.selection.ranges.flatMap(({ from, to }) => {
      const first = state.doc.lineAt(from).number;
      const last = state.doc.lineAt(to).number;

      return Array.from({ length: last - first + 1 }, (_, i) => first + i);
    })
  );

  return [...numbers]
    .map((number) => state.doc.line(number))
    .filter(({ from }) => !placeAt(state, from));
}

function changeLines(
  view: EditorView,
  change: (line: Line) => ChangeSpec
): boolean {
  const { state } = view;

  const changes = state.changes(selectedLines(state).map(change));

  view.dispatch({
    changes,
    scrollIntoView: true,
    selection: state.selection.map(changes, 1),
    userEvent: 'input',
  });

  return true;
}

function toggleInline(mark: '*' | '**'): Command {
  return (view) => {
    const { state } = view;

    const { length } = mark;

    view.dispatch(
      state.changeByRange((range) => {
        const { from, to } = range.empty
          ? (state.wordAt(range.head) ?? range)
          : range;

        const before = countStars(
          /\*{0,3}$/,
          state.sliceDoc(Math.max(0, from - 3), from)
        );

        const after = countStars(/^\*{0,3}/, state.sliceDoc(to, to + 3));

        if (hasMark(mark, before) && hasMark(mark, after)) {
          return {
            changes: [
              { from: from - length, to: from },
              { from: to, to: to + length },
            ],
            range: EditorSelection.range(
              range.anchor - length,
              range.head - length
            ),
          };
        }

        return {
          changes: [
            { from, insert: mark },
            { from: to, insert: mark },
          ],
          range: EditorSelection.range(
            range.anchor + length,
            range.head + length
          ),
        };
      }),
      { scrollIntoView: true, userEvent: 'input' }
    );

    return true;
  };
}

function toggleItem(marker: string): Command {
  return (view) => {
    const remove = selectedLines(view.state).every((line) => {
      const item = LIST_ITEM.exec(line.text)![2] ?? '';

      return item !== '' && item.includes('[') === marker.includes('[');
    });

    return changeLines(view, (line) => {
      const [, indent, item = ''] = LIST_ITEM.exec(line.text)!;

      const from = line.from + indent.length;

      return {
        from,
        insert: remove ? '' : marker,
        to: from + item.length,
      };
    });
  };
}

export const toggleBold = toggleInline('**');

export const toggleChecklist = toggleItem('- [ ] ');

export const toggleHeading: Command = (view) =>
  changeLines(view, (line) => {
    const heading = HEADING.exec(line.text);

    const level = ((heading?.[1].length ?? 0) + 1) % (MAX_HEADING_LEVEL + 1);

    return {
      from: line.from,
      insert: level === 0 ? '' : `${'#'.repeat(level)} `,
      to: line.from + (heading?.[0].length ?? 0),
    };
  });

export const toggleItalic = toggleInline('*');

export const toggleList = toggleItem('- ');
