import { type Person, parsePerson } from '@/lib/person';
import { LoroAdaptor, LoroEphemeralAdaptor } from 'loro-adaptors/loro';
import {
  Cursor,
  EphemeralStore,
  LoroDoc,
  UndoManager,
  type Value,
} from 'loro-crdt';
import {
  ClientStatus,
  LoroWebsocketClient,
  RoomJoinStatus,
  type RoomJoinStatusValue,
} from 'loro-websocket';

const HEARTBEAT_INTERVAL = 60_000;

const PRESENCE_TIMEOUT = 300_000;

export type Participant = Person & {
  peer: string;
  self: boolean;
};

export type RemoteCursor = Person & {
  anchor: number;
  head: number;
  key: string;
  peer: string;
};

export type Snapshot = {
  following: string | undefined;
  participants: Participant[];
  ready: boolean;
  status: RoomJoinStatusValue;
  title: string;
};

export class Session {
  readonly doc = new LoroDoc();

  readonly presence = new EphemeralStore(PRESENCE_TIMEOUT);

  readonly text = this.doc.getText('text');

  readonly undoManager = new UndoManager(this.doc, { mergeInterval: 500 });

  private readonly adaptors = [
    new LoroAdaptor(this.doc),
    new LoroEphemeralAdaptor(this.presence),
  ] as const;

  private readonly client: LoroWebsocketClient;

  private destroyed = false;

  private readonly heartbeat: ReturnType<typeof setInterval>;

  private readonly listeners = new Set<() => void>();

  private selection: Record<string, Value> = {};

  private snapshot: Snapshot = {
    following: undefined,
    participants: [],
    ready: false,
    status: RoomJoinStatus.Connecting,
    title: '',
  };

  constructor(
    readonly documentId: string,
    private person: Person,
    url: string
  ) {
    this.doc.setRecordTimestamp(true);

    this.presence.subscribe(() => {
      const participants = this.participants();

      const { following } = this.snapshot;

      this.update({
        following: participants.some(({ peer }) => peer === following)
          ? following
          : undefined,
        participants,
      });
    });

    this.publish();

    this.heartbeat = setInterval(() => {
      this.publish();
    }, HEARTBEAT_INTERVAL);

    this.client = new LoroWebsocketClient({ url });

    this.client.onStatusChange((status) => {
      if (
        status === ClientStatus.Disconnected &&
        this.snapshot.status === RoomJoinStatus.Joined
      ) {
        this.update({ status: RoomJoinStatus.Reconnecting });
      }
    });

    void this.connect();
  }

  private async connect(): Promise<void> {
    const { documentId } = this;

    const [document, presence] = this.adaptors;

    try {
      const [room] = await Promise.all([
        this.client.join({
          crdtAdaptor: document,
          onStatusChange: (status) => {
            this.update({ status });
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

  cursors(): RemoteCursor[] {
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
        : [{ ...person, anchor, head, key: value.head.toString(), peer }];
    });
  }

  destroy(): void {
    this.destroyed = true;

    clearInterval(this.heartbeat);

    this.listeners.clear();

    this.client.destroy();

    for (const adaptor of this.adaptors) {
      adaptor.destroy();
    }
  }

  follow(peer: string | undefined): void {
    if (peer !== this.snapshot.following) {
      this.update({ following: peer });
    }
  }

  readonly getSnapshot = (): Snapshot => this.snapshot;

  private offset(cursor: Uint8Array): number | undefined {
    try {
      return this.doc.getCursorPos(Cursor.decode(cursor))?.offset;
    } catch {
      return undefined;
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

  private publish(): void {
    this.presence.set(this.doc.peerIdStr, {
      ...this.person,
      ...this.selection,
    });
  }

  select(anchor: number, head: number): void {
    const cursors = {
      anchor: this.text.getCursor(anchor)?.encode(),
      head: this.text.getCursor(head)?.encode(),
    };

    this.selection = cursors.anchor && cursors.head ? cursors : {};

    this.publish();
  }

  setPerson(person: Person): void {
    this.person = person;

    this.publish();
  }

  setTitle(title: string): void {
    if (title !== this.snapshot.title) {
      this.update({ title });
    }
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  private update(snapshot: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...snapshot };

    for (const listener of this.listeners) {
      listener();
    }
  }
}
