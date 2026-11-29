import { randomInt } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@7nos/shared';
import { Room, type RoomOptions } from './game/room';

export class RoomManager {
  private rooms = new Map<string, Room>();
  onCreate: (room: Room) => void = () => {};

  constructor(private readonly roomOptions: RoomOptions = {}) {}

  create(): Room {
    let code = '';
    do {
      code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room(code, this.roomOptions);
    this.rooms.set(code, room);
    this.onCreate(room);
    return room;
  }

  get(code: unknown): Room | undefined {
    if (typeof code !== 'string') return undefined;
    return this.rooms.get(code.trim().toUpperCase());
  }

  delete(code: string) {
    this.rooms.get(code)?.dispose();
    this.rooms.delete(code);
  }

  get size() {
    return this.rooms.size;
  }

  /** Drop empty rooms and rooms nobody has been connected to for `maxIdleMs`. */
  sweep(maxIdleMs: number) {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      const idle = now - room.lastActivity;
      if (room.isEmpty || (room.connectedCount === 0 && idle > maxIdleMs)) this.delete(code);
    }
  }

  closeAll() {
    for (const code of [...this.rooms.keys()]) this.delete(code);
  }
}
