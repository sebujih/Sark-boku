import { io, type Socket } from 'socket.io-client';
import type { Ack } from '../../shared/types';

export const socket: Socket = io({
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 400,
  reconnectionDelayMax: 3000,
});

let serverOffset = 0;

export function setServerTime(serverNow: number): void {
  serverOffset = serverNow - Date.now();
}

export function getServerNow(): number {
  return Date.now() + serverOffset;
}

export function emitAck<T extends Ack = Ack>(event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: 'TIMEOUT' } as T);
    }, 15000);
    socket.emit(event, payload, (res: T) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res ?? ({ ok: false, error: 'INTERNAL' } as T));
    });
  });
}
