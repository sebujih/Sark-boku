import { randomInt } from 'node:crypto';
import type { Server } from 'socket.io';
import { ROOM_CODE_ALPHABET } from '../../shared/constants';
import { Room } from './room';

const EMPTY_ROOM_TTL_MS = 10 * 60 * 1000;
const MAX_ROOMS = 600;

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly cleanups = new Map<string, NodeJS.Timeout>();

  constructor(private readonly io: Server) {}

  get(rawCode: string): Room | undefined {
    return this.rooms.get(String(rawCode || '').toUpperCase().trim());
  }

  create(): Room | null {
    if (this.rooms.size >= MAX_ROOMS) return null;
    let code = '';
    for (let attempt = 0; attempt < 80; attempt++) {
      const candidate = Array.from({ length: 4 }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]!).join('');
      if (!this.rooms.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) return null;
    const room = new Room(code, this.io, () => this.handleActivity(code));
    this.rooms.set(code, room);
    return room;
  }

  dispose(code: string): void {
    const room = this.rooms.get(code);
    const timer = this.cleanups.get(code);
    if (timer) {
      clearTimeout(timer);
      this.cleanups.delete(code);
    }
    if (room) {
      room.destroy();
      this.rooms.delete(code);
    }
  }

  roomCount(): number {
    return this.rooms.size;
  }

  private handleActivity(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    const existing = this.cleanups.get(code);
    if (room.connectedCount() === 0 && !room.isDestroyed()) {
      if (existing) return;
      const timer = setTimeout(() => {
        this.cleanups.delete(code);
        const current = this.rooms.get(code);
        if (current && current.connectedCount() === 0) {
          current.destroy();
          this.rooms.delete(code);
        }
      }, EMPTY_ROOM_TTL_MS);
      timer.unref?.();
      this.cleanups.set(code, timer);
    } else if (existing) {
      clearTimeout(existing);
      this.cleanups.delete(code);
    }
  }
}
