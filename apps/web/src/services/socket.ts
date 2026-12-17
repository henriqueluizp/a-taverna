import { io, type Socket } from 'socket.io-client';
import type { Ack, ClientEventName, ClientPayload } from '@taverna/protocol';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    // Nunca usar localhost fixo: usa sempre window.location.origin (em dev o Vite faz proxy de /socket.io)
    socketInstance = io(window.location.origin, {
      path: '/socket.io',
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      transports: ['websocket', 'polling'],
    });
  }
  return socketInstance;
}

export function emitWithAck<K extends ClientEventName>(
  event: K,
  payload: ClientPayload<K>,
  timeoutMs = 8000,
): Promise<Ack> {
  const socket = getSocket();
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({
          ok: false,
          code: 'TIMEOUT',
          message: 'O servidor demorou para responder. Verifique sua conexão.',
        });
      }
    }, timeoutMs);

    socket.emit(event, payload, (ack?: Ack) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (ack && typeof ack === 'object' && 'ok' in ack) {
        resolve(ack);
      } else {
        resolve({ ok: true });
      }
    });
  });
}
