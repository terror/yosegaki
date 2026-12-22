export type Stage = 'met' | 'received' | 'sent';

export type Greeting = {
  id: string;
  peer: string;
  stage: Stage;
};

export type Wave = {
  id: string;
  to: string;
};

export function parseWave(value: unknown): Wave | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const { id, to } = value as Record<string, unknown>;

  return typeof id === 'string' && typeof to === 'string'
    ? { id, to }
    : undefined;
}

export class Waves {
  private readonly received = new Set<string>();

  private readonly seen = new Map<string, string>();

  private readonly sent = new Set<string>();

  receive(peer: string, id: string): Stage | undefined {
    if (this.seen.get(peer) === id) {
      return undefined;
    }

    this.seen.set(peer, id);

    if (this.sent.delete(peer)) {
      return 'met';
    }

    this.received.add(peer);

    return 'received';
  }

  send(peer: string): Stage {
    if (this.received.delete(peer)) {
      return 'met';
    }

    this.sent.add(peer);

    return 'sent';
  }
}
