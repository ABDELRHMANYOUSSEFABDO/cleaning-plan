import type { PushMessage, PushSender } from '../../application/ports.js';

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

/** Expo push service. Failures are logged, never thrown into the job loop. */
export class ExpoPushSender implements PushSender {
  constructor(
    private readonly accessToken: string | undefined,
    private readonly log: (msg: string, err?: unknown) => void,
  ) {}

  async send(messages: readonly PushMessage[]): Promise<void> {
    for (let i = 0; i < messages.length; i += BATCH) {
      const chunk = messages.slice(i, i + BATCH).map((m) => ({ ...m, sound: 'default', priority: 'high' }));
      try {
        const res = await fetch(ENDPOINT, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) this.log(`Expo push failed with HTTP ${res.status}`);
      } catch (error) {
        this.log('Expo push request failed', error);
      }
    }
  }
}

export class NoopPushSender implements PushSender {
  async send(): Promise<void> {}
}
