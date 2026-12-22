import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

interface Schema extends DBSchema {
  updates: {
    indexes: { documentId: string };
    key: number;
    value: { documentId: string; update: Uint8Array };
  };
}

export class DocumentStore {
  private keys: number[] = [];

  private constructor(
    private readonly database: IDBPDatabase<Schema>,
    private readonly documentId: string
  ) {}

  async append(update: Uint8Array): Promise<void> {
    await this.database.add('updates', { documentId: this.documentId, update });
  }

  async clear(): Promise<void> {
    const transaction = this.database.transaction('updates', 'readwrite');

    const keys = await transaction.store
      .index('documentId')
      .getAllKeys(this.documentId);

    await Promise.all([
      ...keys.map(async (key) => transaction.store.delete(key)),
      transaction.done,
    ]);
  }

  close(): void {
    this.database.close();
  }

  async compact(snapshot: Uint8Array): Promise<void> {
    const transaction = this.database.transaction('updates', 'readwrite');

    const [key] = await Promise.all([
      transaction.store.add({ documentId: this.documentId, update: snapshot }),
      ...this.keys.map(async (key) => transaction.store.delete(key)),
      transaction.done,
    ]);

    this.keys = [key];
  }

  async load(): Promise<Uint8Array[]> {
    const index = this.database
      .transaction('updates')
      .store.index('documentId');

    const [keys, values] = await Promise.all([
      index.getAllKeys(this.documentId),
      index.getAll(this.documentId),
    ]);

    this.keys = keys;

    return values.map(({ update }) => update);
  }

  static async open(documentId: string): Promise<DocumentStore> {
    const database = await openDB<Schema>('yosegaki', 1, {
      upgrade(database) {
        database
          .createObjectStore('updates', { autoIncrement: true })
          .createIndex('documentId', 'documentId');
      },
    });

    return new DocumentStore(database, documentId);
  }
}
