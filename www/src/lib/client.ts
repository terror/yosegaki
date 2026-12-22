import { LoroWebsocketClient } from 'loro-websocket';

const OFFLINE = 3001;

export class Client extends LoroWebsocketClient {
  private readonly disconnect = (): void => {
    this.socket?.close(OFFLINE);
  };

  constructor(options: ConstructorParameters<typeof LoroWebsocketClient>[0]) {
    super(options);

    window.addEventListener('offline', this.disconnect);
  }

  override connect(
    options?: Parameters<LoroWebsocketClient['connect']>[0]
  ): Promise<void> {
    const connected = super.connect(options);

    connected.catch(() => {});

    return connected;
  }

  override destroy(): void {
    window.removeEventListener('offline', this.disconnect);

    super.destroy();
  }
}
