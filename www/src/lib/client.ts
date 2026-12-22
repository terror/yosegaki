import { LoroWebsocketClient } from 'loro-websocket';

export class Client extends LoroWebsocketClient {
  override connect(
    options?: Parameters<LoroWebsocketClient['connect']>[0]
  ): Promise<void> {
    const connected = super.connect(options);

    connected.catch(() => {});

    return connected;
  }
}
