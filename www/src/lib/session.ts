import { Client } from '@/lib/client';
import { isViewOnly, newDocumentId } from '@/lib/document-id';
import { DocumentStore } from '@/lib/document-store';
import { isGone } from '@/lib/documents';
import { Locations } from '@/lib/locations';
import { CHANGE_MERGE_SECONDS, commitMetadata, METADATA } from '@/lib/metadata';
import { type Person, parsePerson } from '@/lib/person';
import { Review } from '@/lib/review';
import { settings } from '@/lib/settings';
import { readStorage, writeStorage } from '@/lib/storage';
import { Store } from '@/lib/store';
import { parseVersion, type Version } from '@/lib/versions';
import { type Greeting, parseWave, type Wave, Waves } from '@/lib/waves';
import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import {
  EphemeralStore,
  LoroDoc,
  type OpId,
  UndoManager,
  type Value,
} from 'loro-crdt';
import { UpdateStatusCode } from 'loro-protocol';
import {
  ClientStatus,
  RoomJoinStatus,
  type RoomJoinStatusValue,
} from 'loro-websocket';

const ALONE_KEY = 'just-me';

const COMPACTION_THRESHOLD = 64;

const HEARTBEAT_INTERVAL = 60_000;

const INVALID_MESSAGE = 1008;

const PING_INTERVAL = 10_000;

const PING_TIMEOUT = 5000;

const PRESENCE_TIMEOUT = 300_000;

const REST_DELAY = 60_000;

const REST_INTERVAL = 5000;

export type Participant = Person & {
  peer: string;
  self: boolean;
};

export type RemoteCursor = Person & {
  anchor: number;
  head: number;
  key: string;
  peer: string;
  resting: boolean;
};

export type Snapshot = {
  alone: boolean;
  editedAt: number;
  following: string | undefined;
  full: boolean;
  gone: boolean;
  greeting: Greeting | undefined;
  participants: Participant[];
  ready: boolean;
  resting: ReadonlySet<string>;
  saved: boolean;
  status: RoomJoinStatusValue;
  title: string;
  versions: Version[];
};

export class Session extends Store<Snapshot> {
  private readonly activity = new Map<string, { at: number; key: string }>();

  readonly doc = new LoroDoc();

  readonly presence = new EphemeralStore(PRESENCE_TIMEOUT);

  readonly text = this.doc.getText('text');

  readonly undoManager = new UndoManager(this.doc, {
    excludeOriginPrefixes: [METADATA],
    mergeInterval: 500,
  });

  private readonly adaptors = [
    new LoroAdaptor(this.doc, {
      onUpdateError: (_updates, code) => {
        if (!this.viewing) {
          this.update({
            full: code === UpdateStatusCode.PayloadTooLarge,
            status: RoomJoinStatus.Error,
          });
          void this.check();
        }
      },
    }),
    new LoroEphemeralAdaptor(this.presence),
  ] as const;

  private readonly client: Client;

  private destroyed = false;

  private readonly heartbeat: ReturnType<typeof setInterval>;

  private readonly locations = new Locations(this.doc);

  private persisting = false;

  private persistedVersion = this.doc.oplogVersion();

  private range = { anchor: 0, head: 0 };

  private readonly rest = setInterval(() => {
    this.settle();
  }, REST_INTERVAL);

  readonly review = new Review(
    this.doc,
    () => this.person,
    (update) => {
      this.send(update);
    }
  );

  private selection: Record<string, Value> = {};

  private readonly signatures = this.doc.getMap('people');

  private signed: Person | undefined;

  private store: DocumentStore | undefined;

  private readonly versions = this.doc.getMap('versions');

  readonly viewing: boolean;

  private wave: Wave | undefined;

  private readonly waves = new Waves();

  constructor(
    readonly documentId: string,
    private person: Person,
    url: string,
    private readonly initial?: string,
    readonly cursor = 0
  ) {
    super({
      alone: readStorage(ALONE_KEY) === true,
      editedAt: 0,
      following: undefined,
      full: false,
      gone: false,
      greeting: undefined,
      participants: [],
      ready: false,
      resting: new Set(),
      saved: false,
      status: RoomJoinStatus.Connecting,
      title: '',
      versions: [],
    });

    this.viewing = isViewOnly(documentId);

    this.doc.setChangeMergeInterval(CHANGE_MERGE_SECONDS);
    this.doc.setRecordTimestamp(true);

    this.doc.subscribe(() => {
      const editedAt =
        Math.max(
          0,
          ...this.doc
            .frontiers()
            .map((id) => this.doc.getChangeAt(id).timestamp)
        ) * 1000;

      if (editedAt !== this.snapshot.editedAt) {
        this.update({ editedAt });
      }
    });

    this.versions.subscribe(() => {
      this.update({
        versions: Object.entries(this.versions.toJSON()).flatMap(
          ([id, value]) => parseVersion(id, value) ?? []
        ),
      });
    });

    this.presence.subscribe(() => {
      const participants = this.participants();

      const { following, greeting } = this.snapshot;

      const isHere = (person: string | undefined) =>
        participants.some(({ peer }) => peer === person);

      this.update({
        following: isHere(following) ? following : undefined,
        greeting: isHere(greeting?.peer) ? greeting : undefined,
        participants,
      });

      this.receive();
      this.settle();
    });

    this.publish();

    this.heartbeat = setInterval(() => {
      this.publish();
    }, HEARTBEAT_INTERVAL);

    this.client = new Client({
      pingIntervalMs: PING_INTERVAL,
      pingTimeoutMs: PING_TIMEOUT,
      reconnect: { fatalCloseCodes: [INVALID_MESSAGE] },
      url,
    });

    this.client.onStatusChange((status) => {
      if (
        status === ClientStatus.Disconnected &&
        (this.snapshot.status === RoomJoinStatus.Connecting ||
          this.snapshot.status === RoomJoinStatus.Joined)
      ) {
        this.update({ status: RoomJoinStatus.Reconnecting });
      }
    });

    void this.connect();
  }

  private async check(): Promise<void> {
    try {
      if ((await isGone(this.documentId)) && !this.destroyed) {
        this.update({ gone: true });

        if (this.viewing) {
          await this.erase();
        }
      }
    } catch (error) {
      console.error(error);
    }
  }

  private async connect(): Promise<void> {
    const { documentId } = this;

    const [document, presence] = this.adaptors;

    await this.load();

    if (this.destroyed) {
      return;
    }

    try {
      const [room] = await Promise.all([
        this.client.join({
          crdtAdaptor: document,
          onStatusChange: (status) => {
            this.update({
              status:
                status === RoomJoinStatus.Connecting &&
                this.client.getStatus() === ClientStatus.Disconnected
                  ? RoomJoinStatus.Reconnecting
                  : status,
            });

            if (status === RoomJoinStatus.Error) {
              void this.check();
            }
          },
          roomId: documentId,
        }),
        this.client.join({ crdtAdaptor: presence, roomId: documentId }),
      ]);

      await room.waitForReachingServerVersion();

      this.update({ ready: true });
    } catch (error) {
      if (!this.destroyed) {
        console.error(error);
        this.update({ status: RoomJoinStatus.Error });
      }
    }
  }

  compose(): void {
    this.review.compose(this.range.anchor, this.range.head);
  }

  cursors(): RemoteCursor[] {
    const { alone, resting } = this.snapshot;

    if (alone) {
      return [];
    }

    return this.people().flatMap(({ peer, person, value }) => {
      if (
        peer === this.doc.peerIdStr ||
        !(value.anchor instanceof Uint8Array) ||
        !(value.head instanceof Uint8Array)
      ) {
        return [];
      }

      const anchor = this.offset(value.anchor);
      const head = this.offset(value.head);

      return anchor === undefined || head === undefined
        ? []
        : [
            {
              ...person,
              anchor,
              head,
              key: value.head.toString(),
              peer,
              resting: resting.has(peer),
            },
          ];
    });
  }

  destroy(): void {
    this.destroyed = true;

    clearInterval(this.heartbeat);
    clearInterval(this.rest);

    this.clear();

    this.review.destroy();

    this.flush();

    this.client.destroy();

    for (const adaptor of this.adaptors) {
      adaptor.destroy();
    }
  }

  async erase(): Promise<void> {
    const { store } = this;

    this.store = undefined;

    await store?.clear();

    store?.close();
  }

  private flush(): void {
    if (
      this.store &&
      this.doc.oplogVersion().compare(this.persistedVersion) !== 0
    ) {
      this.store
        .append(
          this.doc.export({ from: this.persistedVersion, mode: 'update' })
        )
        .catch(console.error);
    }

    this.store?.close();
    this.store = undefined;
  }

  dismiss(): void {
    this.update({ greeting: undefined });
  }

  follow(peer: string | undefined): void {
    if (peer !== this.snapshot.following) {
      this.update({ following: peer });
    }
  }

  greet(peer: string): void {
    const { greeting } = this.snapshot;

    if (greeting?.peer === peer && greeting.stage === 'sent') {
      return;
    }

    this.wave = { id: newDocumentId(), to: peer };

    this.publish();

    this.update({
      greeting: { id: this.wave.id, peer, stage: this.waves.send(peer) },
    });
  }

  private async load(): Promise<void> {
    const updates = await this.openStore();

    if (this.destroyed) {
      return;
    }

    if (this.initial) {
      this.text.insert(0, this.initial);
      this.doc.commit({ origin: 'initial' });
      this.sign();
      this.undoManager.clear();
    }

    this.update({
      ready: this.initial !== undefined || updates > 0,
      saved: this.store !== undefined,
    });
  }

  nameVersion(name: string, frontiers: OpId[], id = newDocumentId()): void {
    if (name) {
      this.versions.set(id, {
        author: this.person.name,
        frontiers,
        name,
        timestamp: Date.now(),
      });
    } else {
      this.versions.delete(id);
    }

    commitMetadata(this.doc);
  }

  private offset(cursor: Uint8Array): number | undefined {
    try {
      return this.locations.locate(cursor)?.offset;
    } catch {
      return undefined;
    }
  }

  private async openStore(): Promise<number> {
    try {
      const store = await DocumentStore.open(this.documentId);

      const updates = await store.load();

      if (this.destroyed) {
        store.close();
        return 0;
      }

      if (updates.length > 0) {
        this.doc.importBatch(updates);
      }

      this.persistedVersion = this.doc.oplogVersion();

      if (updates.length >= COMPACTION_THRESHOLD) {
        await store.compact(this.doc.export({ mode: 'snapshot' }));
      }

      this.store = store;

      this.doc.subscribe(() => void this.persist());

      return updates.length;
    } catch (error) {
      console.error(error);

      return 0;
    }
  }

  private participants(): Participant[] {
    return this.people().map(({ person, peer }) => ({
      ...person,
      peer,
      self: peer === this.doc.peerIdStr,
    }));
  }

  private people() {
    return Object.entries(this.presence.getAllStates())
      .flatMap(([peer, value]) => {
        const person = parsePerson(value);

        return person
          ? [{ peer, person, value: value as Record<string, Value> }]
          : [];
      })
      .toSorted((a, b) => (a.peer < b.peer ? -1 : 1));
  }

  private async persist(): Promise<void> {
    if (this.persisting) {
      return;
    }

    this.persisting = true;

    try {
      while (
        this.store &&
        this.doc.oplogVersion().compare(this.persistedVersion) !== 0
      ) {
        const version = this.doc.oplogVersion();

        await this.store.append(
          this.doc.export({ from: this.persistedVersion, mode: 'update' })
        );

        this.persistedVersion = version;
      }
    } catch (error) {
      if (!this.destroyed) {
        console.error(error);
        this.store = undefined;
        this.update({ saved: false });
      }
    } finally {
      this.persisting = false;
    }
  }

  private publish(): void {
    if (!this.viewing) {
      this.presence.set(this.doc.peerIdStr, {
        ...this.person,
        ...this.selection,
        ...(this.wave && { wave: this.wave }),
      });
    }
  }

  private receive(): void {
    for (const { peer, value } of this.people()) {
      const wave = parseWave(value.wave);

      if (wave?.to === this.doc.peerIdStr) {
        const stage = this.waves.receive(peer, wave.id);

        if (
          stage &&
          !this.snapshot.alone &&
          (stage === 'met' || settings.getSnapshot().waves)
        ) {
          this.update({ greeting: { id: wave.id, peer, stage } });
        }
      }
    }
  }

  restore(frontiers: OpId[]): void {
    const diff = this.doc
      .diff(this.doc.frontiers(), frontiers, false)
      .find(([id]) => id === this.text.id)?.[1];

    if (diff?.type === 'text' && diff.diff.length > 0) {
      this.undoManager.groupStart();
      this.text.applyDelta(diff.diff);
      this.doc.commit({ origin: 'restore' });
      this.undoManager.groupEnd();
      this.sign();
    }
  }

  select(anchor: number, head: number): void {
    this.range = { anchor, head };

    const cursors = {
      anchor: this.text.getCursor(anchor)?.encode(),
      head: this.text.getCursor(head)?.encode(),
    };

    this.selection = cursors.anchor && cursors.head ? cursors : {};

    this.publish();
  }

  private send(update: Uint8Array): void {
    if (this.snapshot.status === RoomJoinStatus.Joined) {
      try {
        this.client.sendExternalUpdates(
          this.adaptors[0].crdtType,
          this.documentId,
          [update]
        );
      } catch (error) {
        console.warn(error);
      }
    }
  }

  setAlone(alone: boolean): void {
    writeStorage(ALONE_KEY, alone);
    this.update({ alone, following: undefined, greeting: undefined });
  }

  setPerson(person: Person): void {
    this.person = person;

    this.publish();

    if (this.signed) {
      this.sign();
    }
  }

  setTitle(title: string): void {
    if (title !== this.snapshot.title) {
      this.update({ title });
    }
  }

  private settle(): void {
    const now = Date.now();

    const people = this.people().filter(
      ({ peer }) => peer !== this.doc.peerIdStr
    );

    for (const { peer, value } of people) {
      const key = [value.anchor, value.head]
        .map((part) => (part instanceof Uint8Array ? part.toString() : ''))
        .join(' ');

      if (this.activity.get(peer)?.key !== key) {
        this.activity.set(peer, { at: now, key });
      }
    }

    const resting = new Set(
      people
        .map(({ peer }) => peer)
        .filter((peer) => now - this.activity.get(peer)!.at >= REST_DELAY)
    );

    const { resting: previous } = this.snapshot;

    if (
      resting.size !== previous.size ||
      [...resting].some((peer) => !previous.has(peer))
    ) {
      this.update({ resting });
    }
  }

  sign(): void {
    if (this.signed !== this.person) {
      this.signed = this.person;
      this.signatures.set(this.doc.peerIdStr, { ...this.person });
      commitMetadata(this.doc);
    }
  }
}
