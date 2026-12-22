import {
  Facet,
  type Extension,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';

const ERROR_DURATION = 8000;

const MAX_EDGE = 2560;

const MAX_SIZE = 10 * 1024 * 1024;

const QUALITY = 0.9;

const TYPES: Record<string, string> = {
  'image/avif': 'image/webp',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

const FAILURES: Record<number, string> = {
  413: 'That image is too large.',
  415: 'That kind of image can’t be used here.',
  507: 'This server is out of space for images.',
};

class UploadError extends Error {}

class NoticeWidget extends WidgetType {
  constructor(
    private readonly message: string,
    private readonly role: 'alert' | 'status'
  ) {
    super();
  }

  override eq(other: NoticeWidget): boolean {
    return this.message === other.message && this.role === other.role;
  }

  override toDOM(): HTMLElement {
    const notice = document.createElement('span');

    notice.className = 'cm-notice';
    notice.role = this.role;
    notice.textContent = this.message;

    return notice;
  }
}

const documentId = Facet.define<string, string>({
  combine: ([id]) => id,
});

const hideNotice = StateEffect.define<symbol>();

const showNotice = StateEffect.define<{
  id: symbol;
  position: number;
  widget: NoticeWidget;
}>();

const notices = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  provide: (field) => EditorView.decorations.from(field),
  update: (value, { changes, effects }) =>
    effects.reduce((value, effect) => {
      if (effect.is(hideNotice)) {
        return value.update({
          filter: (_from, _to, { spec }) => spec.id !== effect.value,
        });
      }

      if (effect.is(showNotice)) {
        const { id, position, widget } = effect.value;

        return value.update({
          add: [Decoration.widget({ id, side: 1, widget }).range(position)],
          sort: true,
        });
      }

      return value;
    }, value.map(changes)),
});

function noticePosition(view: EditorView, id: symbol): number {
  const cursor = view.state.field(notices).iter();

  while (cursor.value) {
    if (cursor.value.spec.id === id) {
      return cursor.from;
    }

    cursor.next();
  }

  return view.state.selection.main.head;
}

async function encode(file: File): Promise<Blob> {
  if (file.type === 'image/gif') {
    return file;
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new UploadError(FAILURES[415]);
  });

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));

  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(bitmap.width * scale)),
    Math.max(1, Math.round(bitmap.height * scale))
  );

  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  bitmap.close();

  return canvas.convertToBlob({
    quality: QUALITY,
    type: TYPES[file.type] ?? 'image/jpeg',
  });
}

async function upload(id: string, file: File): Promise<string> {
  const body = await encode(file);

  if (body.size > MAX_SIZE) {
    throw new UploadError(FAILURES[413]);
  }

  const response = await fetch(`/api/images/${id}`, {
    body,
    method: 'POST',
  });

  if (!response.ok) {
    throw new UploadError(FAILURES[response.status]);
  }

  const alt = file.name.replace(/\.\w+$/, '').replaceAll(/[[\]\\\s]+/g, ' ');

  return `![${alt.trim() || 'image'}](${await response.text()})`;
}

class Uploader {
  private destroyed = false;

  constructor(private readonly view: EditorView) {}

  destroy(): void {
    this.destroyed = true;
  }

  private fail(position: number, error: unknown): void {
    console.error(error);

    const message =
      (error instanceof UploadError && error.message) ||
      'That image couldn’t be uploaded. Check your connection and try again.';

    const hide = this.notify(position, message, 'alert');

    setTimeout(() => {
      if (!this.destroyed) {
        this.view.dispatch({ effects: hideNotice.of(hide) });
      }
    }, ERROR_DURATION);
  }

  async insert(files: File[], position: number): Promise<void> {
    const { view } = this;

    const id = this.notify(
      position,
      files.length === 1 ? 'Adding image…' : `Adding ${files.length} images…`,
      'status'
    );

    const results = await Promise.allSettled(
      files.map(async (file) => upload(view.state.facet(documentId), file))
    );

    if (this.destroyed) {
      return;
    }

    const from = noticePosition(view, id);

    const images = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : []
    );

    const line = view.state.doc.lineAt(from);

    const before = view.state.sliceDoc(line.from, from).trim() ? '\n\n' : '';

    const after = from === line.to ? '\n' : '\n\n';

    const insert =
      images.length > 0 ? before + images.join('\n\n') + after : '';

    view.dispatch({
      changes: { from, insert },
      effects: hideNotice.of(id),
      ...(view.state.selection.main.empty &&
        view.state.selection.main.head === from && {
          selection: { anchor: from + insert.length },
        }),
      userEvent: 'input',
    });

    const failed = results.find(({ status }) => status === 'rejected');

    if (failed?.status === 'rejected') {
      this.fail(from + insert.length, failed.reason);
    }
  }

  private notify(
    position: number,
    message: string,
    role: 'alert' | 'status'
  ): symbol {
    const id = Symbol('notice');

    this.view.dispatch({
      effects: showNotice.of({
        id,
        position,
        widget: new NoticeWidget(message, role),
      }),
    });

    return id;
  }
}

const uploader = ViewPlugin.fromClass(Uploader);

const theme = EditorView.baseTheme({
  '.cm-notice': {
    '&[role=alert]': { color: 'var(--destructive)' },
    color: 'var(--muted-foreground)',
    fontSize: 'var(--text-caption)',
    padding: '0 4px',
  },
});

export function insertImages(
  view: EditorView,
  files: Iterable<File>,
  position = view.state.selection.main.head
): boolean {
  const images = [...files].filter(({ type }) => type.startsWith('image/'));

  if (images.length === 0 || view.state.readOnly) {
    return false;
  }

  void view.plugin(uploader)?.insert(images, position);

  return true;
}

export function imageUpload(id: string): Extension {
  return [
    EditorView.domEventHandlers({
      drop: (event, view) =>
        insertImages(
          view,
          event.dataTransfer?.files ?? [],
          view.posAtCoords(event) ?? undefined
        ),
      paste: ({ clipboardData }, view) =>
        !clipboardData?.getData('text/plain') &&
        insertImages(view, clipboardData?.files ?? []),
    }),
    documentId.of(id),
    notices,
    theme,
    uploader,
  ];
}
