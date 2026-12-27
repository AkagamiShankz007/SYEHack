import { randomUUID } from 'node:crypto';
import type { LineState } from '../../../packages/contracts/index.ts';

export interface RoomParticipant {
  id: string;
  name: string;
  lang: string;
  joinedAt: string;
}

export interface RecallRoom {
  roomId: string;
  bookId: string;
  participants: RoomParticipant[];
  lineStates: Record<string, LineState>;
  turns: Array<{ playerId: string; lineId: string; label: 'ink' | 'amber' | 'null'; ts: number }>;
  createdAt: string;
  updatedAt: string;
}

const rooms = new Map<string, RecallRoom>();

/**
 * F40 — 2-player cross-lingual recall room (shared returning page, max 2 players).
 */
export function createRecallRoom(input: {
  bookId: string;
  hostName: string;
  hostLang?: string;
}): RecallRoom {
  const roomId = `room-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const room: RecallRoom = {
    roomId,
    bookId: input.bookId,
    participants: [
      {
        id: 'p1',
        name: input.hostName.trim() || 'Reader 1',
        lang: input.hostLang ?? 'en',
        joinedAt: now,
      },
    ],
    lineStates: {},
    turns: [],
    createdAt: now,
    updatedAt: now,
  };
  rooms.set(roomId, room);
  return room;
}

export function joinRecallRoom(input: {
  roomId: string;
  guestName: string;
  guestLang?: string;
}): RecallRoom {
  const room = rooms.get(input.roomId);
  if (!room) throw new Error(`Room not found: ${input.roomId}`);
  if (room.participants.length >= 2) {
    throw new Error('Room is full (maximum 2 readers).');
  }
  const now = new Date().toISOString();
  room.participants.push({
    id: 'p2',
    name: input.guestName.trim() || 'Reader 2',
    lang: input.guestLang ?? 'hi',
    joinedAt: now,
  });
  room.updatedAt = now;
  return room;
}

export function recordRoomTurn(input: {
  roomId: string;
  playerId: string;
  lineId: string;
  label: 'ink' | 'amber' | 'null';
}): RecallRoom {
  const room = rooms.get(input.roomId);
  if (!room) throw new Error(`Room not found: ${input.roomId}`);
  room.lineStates[input.lineId] =
    input.label === 'ink' ? 'inked' : input.label === 'amber' ? 'amber' : 'spoken';
  room.turns.push({
    playerId: input.playerId,
    lineId: input.lineId,
    label: input.label,
    ts: Date.now(),
  });
  room.updatedAt = new Date().toISOString();
  return room;
}

export function getRecallRoom(roomId: string): RecallRoom | undefined {
  return rooms.get(roomId);
}

export function clearRecallRooms(): void {
  rooms.clear();
}
