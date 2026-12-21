import { METADATA } from '@/lib/metadata';
import { parsePerson, type Person } from '@/lib/person';
import {
  type Change,
  type LoroDoc,
  type OpId,
  type PeerID,
  VersionVector,
} from 'loro-crdt';

const MOMENT_SECONDS = 600;

export type Author = {
  color?: Person['color'];
  name: string;
};

export type Moment = {
  authors: Author[];
  position: number;
  timestamp: number;
};

export type Segment = {
  author: Author;
  from: number;
  to: number;
};

type Edit = Change & {
  size: number;
  start: number;
};

const UNKNOWN: Author = { name: 'Someone' };

function isSame(a: Author, b: Author): boolean {
  return a.color === b.color && a.name === b.name;
}

function unique(authors: Author[]): Author[] {
  return authors.filter(
    (author, i) => authors.findIndex((other) => isSame(author, other)) === i
  );
}

export class History {
  readonly length: number;

  readonly text;

  private readonly doc: LoroDoc;

  private readonly edits: Edit[];

  private readonly latest: OpId[];

  private readonly people: Map<string, Author>;

  constructor(doc: LoroDoc) {
    this.doc = doc.fork();

    this.latest = this.doc.oplogFrontiers();

    this.text = this.doc.getText('text');

    this.people = new Map(
      Object.entries(this.doc.getMap('people').toJSON()).flatMap(
        ([peer, value]) => {
          const person = parsePerson(value);
          return person ? [[peer, person]] : [];
        }
      )
    );

    const changes = [...this.doc.getAllChanges().values()]
      .flat()
      .toSorted((a, b) => a.lamport - b.lamport || (a.peer < b.peer ? -1 : 1));

    let start = 0;

    this.edits = changes.map((change) => {
      const size = change.message === METADATA ? 0 : change.length;

      const edit = { ...change, size, start };

      start += size;

      return edit;
    });

    this.length = start;
  }

  private author(peer: string): Author {
    return this.people.get(peer) ?? UNKNOWN;
  }

  authors(position: number): Author[] {
    return unique(
      this.edits
        .filter(({ size, start }) => size > 0 && start < position)
        .map(({ peer }) => this.author(peer))
    );
  }

  checkout(frontiers: OpId[]): void {
    this.doc.checkout(frontiers);
  }

  contains(frontiers: OpId[]): boolean {
    try {
      this.doc.frontiersToVV(frontiers);
      return true;
    } catch {
      return false;
    }
  }

  frontiers(position: number): OpId[] {
    if (position >= this.length) {
      return this.latest;
    }

    const version = new Map<PeerID, number>();

    for (const { counter, length, peer, size, start } of this.edits) {
      if (start > position || (start === position && size > 0)) {
        break;
      }

      version.set(
        peer,
        counter + (size > 0 ? Math.min(length, position - start) : length)
      );
    }

    return this.doc.vvToFrontiers(new VersionVector(version));
  }

  moments(): Moment[] {
    const moments: (Moment & { start: number })[] = [];

    for (const { peer, size, start, timestamp } of this.edits) {
      if (size === 0) {
        continue;
      }

      const author = this.author(peer);

      const position = start + size;

      const last = moments.at(-1);

      if (last && Math.abs(timestamp - last.start) < MOMENT_SECONDS) {
        last.authors = unique([...last.authors, author]);
        last.position = position;
        last.timestamp = Math.max(last.timestamp, timestamp * 1000);
      } else {
        moments.push({
          authors: [author],
          position,
          start: timestamp,
          timestamp: timestamp * 1000,
        });
      }
    }

    return moments.map(({ authors, position, timestamp }) => ({
      authors,
      position,
      timestamp,
    }));
  }

  position(frontiers: OpId[]): number {
    return Math.max(
      0,
      ...frontiers.map(({ counter, peer }) => {
        const edit = this.edits.find(
          (edit) =>
            edit.peer === peer &&
            edit.counter <= counter &&
            counter < edit.counter + edit.length
        );

        return edit
          ? edit.start + Math.min(edit.size, counter - edit.counter + 1)
          : 0;
      })
    );
  }

  segments(): Segment[] {
    const segments: Segment[] = [];

    for (const { peer, size, start } of this.edits) {
      const author = this.author(peer);

      const last = segments.at(-1);

      if (last && isSame(last.author, author)) {
        last.to = start + size;
      } else if (size > 0) {
        segments.push({ author, from: start, to: start + size });
      }
    }

    return segments;
  }

  timestamp(position: number): number | undefined {
    const edit = this.edits.findLast(
      ({ size, start }) => size > 0 && start < position
    );

    return edit && edit.timestamp * 1000;
  }

  written(from: number, to: number): Segment[] {
    const segments: Segment[] = [];

    for (let position = from; position < to; position++) {
      const cursor = this.text.getCursor(position);

      const id = cursor?.pos();

      cursor?.free();

      const last = segments.at(-1);

      const author = id ? this.author(id.peer) : last?.author;

      if (last && author === last.author) {
        last.to = position + 1;
      } else if (author) {
        segments.push({ author, from: position, to: position + 1 });
      }
    }

    return segments;
  }
}
