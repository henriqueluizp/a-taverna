import { io as ioClient, type Socket } from 'socket.io-client';
import type { Ack, ClientEventName, ClientPayload, ServerEventName, ServerPayload } from '@taverna/protocol';
import {
  createTavernaServer,
  type TavernaServerInstance,
  type TavernaServerOptions,
} from '../../apps/server/src/index.js';

export interface TestClient {
  socket: Socket;
  playerId: string | null;
  sessionToken: string | null;
  events: Array<{ name: string; payload: unknown }>;
  lastPublicState: ServerPayload<'game:public-state'> | null;
  lastPrivateState: ServerPayload<'game:private-state'> | null;
  lastRoomState: ServerPayload<'room:state'> | null;
  emitAck<K extends ClientEventName>(event: K, payload: ClientPayload<K>): Promise<Ack>;
  waitForEvent<K extends ServerEventName>(
    event: K,
    predicate?: (payload: ServerPayload<K>) => boolean,
    timeoutMs?: number,
  ): Promise<ServerPayload<K>>;
  disconnect(): Promise<void>;
}

export interface TestHarness {
  server: TavernaServerInstance;
  baseUrl: string;
  clients: TestClient[];
  connectClient(): Promise<TestClient>;
  cleanup(): Promise<void>;
}

let actionSeq = 0;
export function nextActionId(prefix = 'act'): string {
  actionSeq += 1;
  return `${prefix}_${Date.now()}_${actionSeq.toString().padStart(4, '0')}`;
}

export async function createTestHarness(
  options: TavernaServerOptions = {},
): Promise<TestHarness> {
  const server = await createTavernaServer({
    host: '127.0.0.1',
    port: 0,
    databasePath: ':memory:',
    logLevel: 'silent',
    staticDir: false,
    botDelayScale: 0,
    rateLimitPerSecond: 100,
    chatCooldownMs: 0,
    ...options,
  });
  const started = await server.start();
  const baseUrl = started.localUrl;
  const clients: TestClient[] = [];

  const connectClient = async (): Promise<TestClient> => {
    const socket = ioClient(baseUrl, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout conectando socket de teste')), 5000);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    const client: TestClient = {
      socket,
      playerId: null,
      sessionToken: null,
      events: [],
      lastPublicState: null,
      lastPrivateState: null,
      lastRoomState: null,
      emitAck(event, payload) {
        return new Promise<Ack>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error(`Timeout aguardando ack de ${event}`)),
            5000,
          );
          socket.emit(event, payload, (ack: Ack) => {
            clearTimeout(timer);
            resolve(ack);
          });
        });
      },
      waitForEvent(event, predicate, timeoutMs = 5000) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            socket.off(event as string, handler);
            reject(new Error(`Timeout aguardando evento ${event}`));
          }, timeoutMs);

          const handler = (payload: unknown) => {
            const typed = payload as ServerPayload<typeof event>;
            if (!predicate || predicate(typed)) {
              clearTimeout(timer);
              socket.off(event as string, handler);
              resolve(typed);
            }
          };

          socket.on(event as string, handler);
        });
      },
      async disconnect() {
        if (!socket.connected) return;
        await new Promise<void>((resolve) => {
          socket.once('disconnect', () => resolve());
          socket.disconnect();
        });
      },
    };

    socket.onAny((name: string, payload: unknown) => {
      client.events.push({ name, payload });
      if (name === 'session:restored') {
        const data = payload as ServerPayload<'session:restored'>;
        client.playerId = data.playerId;
        if (data.sessionToken) {
          client.sessionToken = data.sessionToken;
        }
      } else if (name === 'game:public-state') {
        client.lastPublicState = payload as ServerPayload<'game:public-state'>;
      } else if (name === 'game:private-state') {
        client.lastPrivateState = payload as ServerPayload<'game:private-state'>;
      } else if (name === 'room:state') {
        client.lastRoomState = payload as ServerPayload<'room:state'>;
      }
    });

    clients.push(client);
    return client;
  };

  const cleanup = async () => {
    for (const c of clients) {
      if (c.socket.connected) {
        c.socket.disconnect();
      }
    }
    clients.length = 0;
    await server.stop();
  };

  return { server, baseUrl, clients, connectClient, cleanup };
}

export async function waitUntil(
  condition: () => boolean,
  timeoutMs = 5000,
  intervalMs = 15,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`waitUntil expirou após ${timeoutMs}ms`);
}
