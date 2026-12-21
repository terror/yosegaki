import { type Hunk, toHunks } from '@/lib/hunks';
import { CHANGE_MERGE_SECONDS, commitMetadata, METADATA } from '@/lib/metadata';
import type { Person } from '@/lib/person';
import { Store } from '@/lib/store';
import { type LoroDoc, UndoManager } from 'loro-crdt';

export class Draft extends Store<{ hunks: Hunk[] }> {
  readonly doc: LoroDoc;

  readonly text;

  readonly undoManager: UndoManager;

  private scheduled = false;

  private readonly unsubscribe: () => void;

  constructor(private readonly live: LoroDoc) {
    super({ hunks: [] });

    this.doc = live.fork();

    this.doc.setChangeMergeInterval(CHANGE_MERGE_SECONDS);
    this.doc.setRecordTimestamp(true);

    this.text = this.doc.getText('text');

    this.undoManager = new UndoManager(this.doc, {
      excludeOriginPrefixes: [METADATA],
      mergeInterval: 500,
    });

    this.doc.subscribe(() => {
      this.schedule();
    });

    this.unsubscribe = live.subscribe(() => {
      this.doc.import(
        live.export({ from: this.doc.oplogVersion(), mode: 'update' })
      );
    });
  }

  destroy(): void {
    this.clear();
    this.unsubscribe();
  }

  export(person: Person): Uint8Array {
    const peer = this.doc.peerIdStr;

    this.doc.getMap('people').set(peer, { ...person });

    commitMetadata(this.doc);

    return this.doc.export({
      mode: 'updates-in-range',
      spans: [
        {
          id: { counter: 0, peer },
          len: this.doc.oplogVersion().get(peer) ?? 0,
        },
      ],
    });
  }

  hunks(): Hunk[] {
    const diff = this.doc
      .diff(this.live.frontiers(), this.doc.frontiers(), false)
      .find(([id]) => id === this.text.id)?.[1];

    return diff?.type === 'text'
      ? toHunks(diff.diff, this.live.getText('text').toString())
      : [];
  }

  private schedule(): void {
    if (!this.scheduled) {
      this.scheduled = true;

      queueMicrotask(() => {
        this.scheduled = false;
        this.update({ hunks: this.hunks() });
      });
    }
  }
}
