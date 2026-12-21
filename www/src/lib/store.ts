export class Store<T extends object> {
  private readonly listeners = new Set<() => void>();

  constructor(protected snapshot: T) {}

  protected clear(): void {
    this.listeners.clear();
  }

  readonly getSnapshot = (): T => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  };

  protected update(snapshot: Partial<T>): void {
    this.snapshot = { ...this.snapshot, ...snapshot };

    for (const listener of this.listeners) {
      listener();
    }
  }
}
