import { Cursor, type LoroDoc } from 'loro-crdt';

type Location = {
  deleted: boolean;
  offset: number;
};

export class Locations {
  private readonly moved = new Map<string, Uint8Array>();

  constructor(private readonly doc: LoroDoc) {}

  locate(cursor: Uint8Array): Location | undefined {
    const key = cursor.toString();

    const moved = this.moved.get(key);

    const position = this.doc.getCursorPos(Cursor.decode(moved ?? cursor));

    if (!position) {
      return undefined;
    }

    const { offset, update } = position;

    if (update) {
      this.moved.set(key, update.encode());
    }

    return { deleted: Boolean(moved ?? update), offset };
  }
}
