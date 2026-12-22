import { Store } from '@/lib/store';
import type { Alignment } from '@/lib/table';
import { placeAt } from '@/lib/table-layout';
import {
  type EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';

type Box = {
  height: number;
  left: number;
  top: number;
  width: number;
};

export type Target = {
  alignment: Alignment | undefined;
  column: number;
  columnBox: Box;
  columns: number;
  host: HTMLElement;
  row: number;
  rowBox: Box;
  rows: number;
  tableBox: Box;
  view: EditorView;
};

function measure(view: EditorView, host: HTMLElement): Target | undefined {
  const place = placeAt(view.state);

  if (!place) {
    return undefined;
  }

  const { cell, column, row, table } = place;

  const { node } = view.domAtPos(cell.content.from);

  const element = node instanceof Element ? node : node.parentElement;

  const line = element?.closest('.cm-line');

  const wrapper = element?.closest('.cm-table');

  const heading = line?.querySelector(`[data-column="${column}"]`);

  if (!heading || !line || !wrapper) {
    return undefined;
  }

  const { scrollDOM } = view;

  const bounds = scrollDOM.getBoundingClientRect();

  const box = (element: Element): Box => {
    const { height, left, top, width } = element.getBoundingClientRect();

    return {
      height,
      left: left - bounds.left + scrollDOM.scrollLeft,
      top: top - bounds.top + scrollDOM.scrollTop,
      width,
    };
  };

  return {
    alignment: table.alignments[column],
    column,
    columnBox: box(heading),
    columns: table.delimiter.cells.length,
    host,
    row,
    rowBox: box(line),
    rows: table.rows.length,
    tableBox: box(wrapper),
    view,
  };
}

class Tracker implements PluginValue {
  private readonly host = document.createElement('div');

  constructor(
    view: EditorView,
    private readonly show: (target: Target | undefined) => void
  ) {
    this.host.className = 'cm-table-controls';

    view.scrollDOM.append(this.host);

    this.schedule(view);
  }

  destroy(): void {
    this.host.remove();
    this.show(undefined);
  }

  private schedule(view: EditorView): void {
    view.requestMeasure({
      key: this,
      read: () => measure(view, this.host),
      write: this.show,
    });
  }

  update({
    docChanged,
    geometryChanged,
    selectionSet,
    view,
    viewportChanged,
  }: ViewUpdate): void {
    if (docChanged || geometryChanged || selectionSet || viewportChanged) {
      this.schedule(view);
    }
  }
}

export class TableControls extends Store<{ target: Target | undefined }> {
  readonly extension = ViewPlugin.define(
    (view) =>
      new Tracker(view, (target) => {
        if (target ?? this.snapshot.target) {
          this.update({ target });
        }
      })
  );

  constructor() {
    super({ target: undefined });
  }
}
