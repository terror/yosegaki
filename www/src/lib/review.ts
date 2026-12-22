import { newDocumentId } from '@/lib/document-id';
import { Draft } from '@/lib/draft';
import type { Hunk } from '@/lib/hunks';
import { Locations } from '@/lib/locations';
import { commitMetadata } from '@/lib/metadata';
import { parsePerson, type Person } from '@/lib/person';
import { Previews } from '@/lib/previews';
import { Store } from '@/lib/store';
import type { LoroDoc, LoroMap, LoroText } from 'loro-crdt';

const REFRESH_DELAY = 100;

type Anchor = {
  end: Uint8Array;
  quote: string;
  start: Uint8Array;
};

type Span = {
  from: number;
  to: number;
};

export type Reply = {
  author: Person;
  body: string;
  id: string;
  timestamp: number;
};

export type Comment = Reply &
  Span & {
    quote: string;
    replies: Reply[];
    resolved: boolean;
  };

export type Suggestion = {
  author: Person;
  hunks: Hunk[];
  id: string;
  note: string;
  timestamp: number;
};

export type ReviewSnapshot = {
  active: string | undefined;
  comments: Comment[];
  composing: (Span & { quote: string }) | undefined;
  draft: Draft | undefined;
  open: boolean | undefined;
  suggestions: Suggestion[];
};

function parseAnchor(value: Record<string, unknown>): Anchor | undefined {
  const { end, quote, start } = value;

  return end instanceof Uint8Array &&
    start instanceof Uint8Array &&
    typeof quote === 'string'
    ? { end, quote, start }
    : undefined;
}

function parseReply(
  id: string,
  value: Record<string, unknown>
): Reply | undefined {
  const { body, timestamp } = value;

  const author = parsePerson(value.author);

  return author && typeof body === 'string' && typeof timestamp === 'number'
    ? { author, body, id, timestamp }
    : undefined;
}

function records(map: LoroMap): [string, Record<string, unknown>][] {
  return Object.entries(map.toJSON()).flatMap(([id, value]) =>
    typeof value === 'object' && value !== null ? [[id, { ...value }]] : []
  );
}

export function commentSpan(
  source: string,
  anchor: number,
  head: number
): Span | undefined {
  const from = Math.min(anchor, head);

  const selected = source.slice(from, Math.max(anchor, head));

  if (selected.trim()) {
    const start = from + selected.search(/\S/);
    return { from: start, to: start + selected.trim().length };
  }

  const lineEnd = (position: number) => {
    const end = source.indexOf('\n', position);
    return end === -1 ? source.length : end;
  };

  const before = source.slice(0, lineEnd(from)).trimEnd().length;

  const to =
    before || source.slice(0, lineEnd(source.search(/\S/))).trimEnd().length;

  const start = source.lastIndexOf('\n', to - 1) + 1;

  const line = source.slice(start, to);

  return line.trim() ? { from: start + line.search(/\S/), to } : undefined;
}

export class Review extends Store<ReviewSnapshot> {
  private anchor: Anchor | undefined;

  private readonly comments: LoroMap;

  private readonly locations: Locations;

  private readonly previews: Previews;

  private readonly replies: LoroMap;

  private scheduled = false;

  private readonly suggestions: LoroMap;

  private readonly text: LoroText;

  private timeout: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly doc: LoroDoc,
    private readonly person: () => Person,
    private readonly send: (update: Uint8Array) => void
  ) {
    super({
      active: undefined,
      comments: [],
      composing: undefined,
      draft: undefined,
      open: undefined,
      suggestions: [],
    });

    this.comments = doc.getMap('comments');
    this.locations = new Locations(doc);
    this.previews = new Previews(doc);
    this.replies = doc.getMap('replies');
    this.suggestions = doc.getMap('suggestions');
    this.text = doc.getText('text');

    for (const map of [this.comments, this.replies, this.suggestions]) {
      map.subscribe(() => {
        this.schedule();
      });
    }

    this.text.subscribe(() => {
      const { comments, composing, suggestions } = this.snapshot;

      if (composing || comments.length > 0 || suggestions.length > 0) {
        this.timeout ??= setTimeout(() => {
          this.refresh();
        }, REFRESH_DELAY);
      }
    });

    this.schedule();
  }

  accept(id: string): void {
    const update = this.branch(id);

    if (update) {
      this.doc.import(update);
      this.send(update);
      this.dismiss(id);
    }
  }

  activate(active: string | undefined): void {
    if (active) {
      this.update({ active, open: true });
    } else if (this.snapshot.active) {
      this.update({ active });
    }
  }

  author(): Person {
    return this.person();
  }

  private branch(id: string): Uint8Array | undefined {
    const update = records(this.suggestions).find(([key]) => key === id)?.[1]
      .update;

    return update instanceof Uint8Array ? update : undefined;
  }

  cancel(): void {
    this.anchor = undefined;
    this.update({ composing: undefined });
  }

  comment(body: string): void {
    if (this.anchor) {
      const id = this.create(this.comments, {
        ...this.anchor,
        body,
        resolved: false,
      });

      this.anchor = undefined;

      this.update({ active: id });
    }
  }

  compose(anchor: number, head: number): void {
    const source = this.text.toString();

    const span = commentSpan(source, anchor, head);

    const start = span && this.text.getCursor(span.from)?.encode();

    const end =
      span &&
      (
        this.text.getCursor(span.to - 1) ?? this.text.getCursor(span.to - 2)
      )?.encode();

    if (start && end) {
      const quote = source.slice(span.from, span.to);

      this.anchor = { end, quote, start };

      this.update({
        active: undefined,
        composing: { ...span, quote },
        open: true,
      });
    }
  }

  private create(map: LoroMap, value: Record<string, unknown>): string {
    const id = newDocumentId();

    map.set(id, {
      ...value,
      author: { ...this.person() },
      timestamp: Date.now(),
    });

    commitMetadata(this.doc);

    return id;
  }

  destroy(): void {
    this.clear();
    clearTimeout(this.timeout);
    this.snapshot.draft?.destroy();
  }

  discard(): void {
    this.snapshot.draft?.destroy();
    this.update({ draft: undefined });
  }

  dismiss(id: string): void {
    this.suggestions.delete(id);
    commitMetadata(this.doc);
  }

  private locate({ end, start }: Anchor, source: string): Span {
    try {
      const first = this.locations.locate(start);
      const last = this.locations.locate(end);

      if (first && last) {
        const width = (source.codePointAt(last.offset) ?? 0) > 0xff_ff ? 2 : 1;

        const to = last.deleted ? last.offset : last.offset + width;

        return { from: Math.min(first.offset, to), to };
      }
    } catch (error) {
      console.warn(error);
    }

    return { from: 0, to: 0 };
  }

  private refresh(): void {
    clearTimeout(this.timeout);

    this.timeout = undefined;

    const source = this.text.toString();

    const replies = records(this.replies)
      .flatMap(([id, value]) => {
        const reply = parseReply(id, value);
        return reply ? [{ ...reply, comment: value.comment }] : [];
      })
      .toSorted((a, b) => a.timestamp - b.timestamp);

    const comments = records(this.comments)
      .flatMap(([id, value]): Comment[] => {
        const anchor = parseAnchor(value);
        const comment = parseReply(id, value);

        return anchor && comment
          ? [
              {
                ...comment,
                ...this.locate(anchor, source),
                quote: anchor.quote,
                replies: replies.filter((reply) => reply.comment === id),
                resolved: value.resolved === true,
              },
            ]
          : [];
      })
      .toSorted((a, b) => a.from - b.from || a.timestamp - b.timestamp);

    const suggestions = records(this.suggestions)
      .flatMap(([id, { author, note, timestamp, update }]): Suggestion[] => {
        const person = parsePerson(author);

        return person &&
          typeof note === 'string' &&
          typeof timestamp === 'number' &&
          update instanceof Uint8Array
          ? [
              {
                author: person,
                hunks: this.previews.hunks(update),
                id,
                note,
                timestamp,
              },
            ]
          : [];
      })
      .toSorted((a, b) => a.timestamp - b.timestamp);

    this.update({
      comments,
      composing: this.anchor && {
        ...this.locate(this.anchor, source),
        quote: this.anchor.quote,
      },
      suggestions,
    });
  }

  reply(comment: string, body: string): void {
    this.create(this.replies, { body, comment });
  }

  private schedule(): void {
    if (!this.scheduled) {
      this.scheduled = true;

      queueMicrotask(() => {
        this.scheduled = false;
        this.refresh();
      });
    }
  }

  setOpen(open: boolean): void {
    this.update({ open });
  }

  setResolved(id: string, resolved: boolean): void {
    const comment = records(this.comments).find(([key]) => key === id)?.[1];

    if (comment) {
      this.comments.set(id, { ...comment, resolved });
      commitMetadata(this.doc);
    }
  }

  submit(note: string): void {
    const { draft } = this.snapshot;

    if (draft && draft.hunks().length > 0) {
      const id = this.create(this.suggestions, {
        note,
        update: draft.export(this.person()),
      });

      this.update({ active: id, open: true });
    }

    this.discard();
  }

  suggest(): void {
    this.cancel();

    this.update({ draft: this.snapshot.draft ?? new Draft(this.doc) });
  }
}
