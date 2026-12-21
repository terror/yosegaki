import { type Hunk, toHunks } from '@/lib/hunks';
import { decodeImportBlobMeta, LoroDoc, VersionVector } from 'loro-crdt';

export class Previews {
  private readonly scratch = new LoroDoc();

  constructor(private readonly doc: LoroDoc) {
    this.scratch.detach();
  }

  hunks(update: Uint8Array): Hunk[] {
    try {
      this.scratch.import(
        this.doc.export({ from: this.scratch.oplogVersion(), mode: 'update' })
      );

      this.scratch.import(update);

      const frontiers = this.doc.frontiers();

      const version = this.scratch.frontiersToVV(frontiers).toJSON();

      const branch = decodeImportBlobMeta(
        update,
        false
      ).partialEndVersionVector.toJSON();

      for (const [peer, counter] of branch) {
        version.set(peer, Math.max(version.get(peer) ?? 0, counter));
      }

      const text = this.doc.getText('text');

      const diff = this.scratch
        .diff(
          frontiers,
          this.scratch.vvToFrontiers(new VersionVector(version)),
          false
        )
        .find(([id]) => id === text.id)?.[1];

      return diff?.type === 'text' ? toHunks(diff.diff, text.toString()) : [];
    } catch (error) {
      console.warn(error);
      return [];
    }
  }
}
