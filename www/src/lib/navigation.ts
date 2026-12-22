import {
  documentPath,
  newDocumentId,
  parseDocumentId,
} from '@/lib/document-id';
import type { Session } from '@/lib/session';
import { Store } from '@/lib/store';

type Route = {
  documentId: string | undefined;
  session: Promise<Session> | undefined;
};

export class Navigation extends Store<Route> {
  constructor(
    private readonly openSession: (
      documentId: string,
      initial?: string
    ) => Promise<Session>
  ) {
    super({ documentId: undefined, session: undefined });

    const documentId = parseDocumentId(location.pathname);

    history.replaceState(null, '', this.path(documentId));

    this.show(documentId);

    window.addEventListener('popstate', this.restore);
  }

  private async close(session: Promise<Session> | undefined): Promise<void> {
    try {
      (await session)?.destroy();
    } catch (error) {
      console.error(error);
    }
  }

  create(initial = ''): void {
    if (this.leave()) {
      const documentId = newDocumentId();

      history.pushState(null, '', documentPath(documentId));

      this.show(documentId, initial);
    }
  }

  destroy(): void {
    window.removeEventListener('popstate', this.restore);

    this.show(undefined);

    this.clear();
  }

  private leave(): boolean {
    return (
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })) ||
      window.confirm('Leave without sending your suggestion?')
    );
  }

  open(documentId: string | undefined): void {
    if (documentId !== this.snapshot.documentId && this.leave()) {
      history.pushState(null, '', this.path(documentId));

      this.show(documentId);
    }
  }

  private path(documentId: string | undefined): string {
    return documentId === undefined ? '/' : documentPath(documentId);
  }

  private readonly restore = (): void => {
    const documentId = parseDocumentId(location.pathname);

    if (documentId === this.snapshot.documentId) {
      return;
    }

    if (this.leave()) {
      this.show(documentId);
    } else {
      history.pushState(null, '', this.path(this.snapshot.documentId));
    }
  };

  private show(documentId: string | undefined, initial?: string): void {
    const { session } = this.snapshot;

    this.update({
      documentId,
      session:
        documentId === undefined
          ? undefined
          : this.openSession(documentId, initial),
    });

    void this.close(session);
  }
}
