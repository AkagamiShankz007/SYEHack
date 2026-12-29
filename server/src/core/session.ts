import { randomUUID } from 'node:crypto';
import type { LineState, SessionEvent } from '../../../packages/contracts/index.ts';
import { lineStore } from './lineStore.ts';
import { metrics } from './metrics.ts';

export const EVENT_SCHEMA_VERSION = 1;
const MAX_EVENTS_PER_SESSION = 500;

export interface SessionRecord {
  id: string;
  bookId: string;
  sectionId?: string;
  deviceId?: string;
  token: string;
  tokenUsed: boolean;
  expiresAt: number;
  createdAt: string;
  updatedAt: string;
  lang: string;
  demoLane: boolean;
  lineStates: Record<string, LineState>;
  events: SessionEvent[];
}

type SessionListener = (event: SessionEvent) => void;

class SessionManager {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly listeners = new Map<string, Set<SessionListener>>();

  create(input: {
    bookId: string;
    sectionId?: string;
    deviceId?: string;
    lang?: string;
    demoLane?: boolean;
    sessionId?: string;
  }): SessionRecord {
    const id = input.sessionId?.trim() || `sess-${randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const lines = lineStore.getLines(input.bookId);
    const lineStates: Record<string, LineState> = {};
    for (const line of lines) {
      lineStates[line.id] = 'unread';
    }

    const record: SessionRecord = {
      id,
      bookId: input.bookId,
      sectionId: input.sectionId,
      deviceId: input.deviceId,
      token: randomUUID().replace(/-/g, ''),
      tokenUsed: false,
      expiresAt: Date.now() + 10 * 60 * 1000,
      createdAt: now,
      updatedAt: now,
      lang: input.lang ?? 'en',
      demoLane: Boolean(input.demoLane),
      lineStates,
      events: [],
    };
    this.sessions.set(id, record);
    metrics.setSessionCount(this.sessions.size);

    this.emit(id, 'ingest', {
      v: EVENT_SCHEMA_VERSION,
      bookId: input.bookId,
      lineCount: lines.length,
      status: lines.length > 0 ? 'ready' : 'pending',
    });

    return record;
  }

  get(sessionId: string): SessionRecord | undefined {
    return this.sessions.get(sessionId);
  }

  list(): SessionRecord[] {
    return [...this.sessions.values()];
  }

  emit(
    sessionId: string,
    t: SessionEvent['t'],
    payload: Record<string, unknown>,
  ): SessionEvent | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;

    const tickStart = performance.now();
    const event: SessionEvent = {
      t,
      ts: Date.now(),
      payload: {
        v: EVENT_SCHEMA_VERSION,
        sessionId,
        ...payload,
      },
    };

    if (t === 'line_state' && typeof payload.lineId === 'string' && typeof payload.state === 'string') {
      session.lineStates[payload.lineId] = payload.state as LineState;
    } else if (t === 'ink' && typeof payload.lineId === 'string') {
      session.lineStates[payload.lineId] = 'inked';
    }

    session.updatedAt = new Date().toISOString();
    session.events.push(event);
    if (session.events.length > MAX_EVENTS_PER_SESSION) {
      session.events.shift();
    }

    const subs = this.listeners.get(sessionId);
    if (subs) {
      for (const cb of subs) {
        cb(event);
      }
    }

    metrics.recordWsTick(performance.now() - tickStart);
    return event;
  }

  eventsSince(sessionId: string, sinceTs = 0): SessionEvent[] {
    const session = this.sessions.get(sessionId);
    if (!session) return [];
    return session.events.filter((e) => e.ts > sinceTs);
  }

  subscribe(sessionId: string, listener: SessionListener): () => void {
    let subs = this.listeners.get(sessionId);
    if (!subs) {
      subs = new Set();
      this.listeners.set(sessionId, subs);
    }
    subs.add(listener);
    return () => {
      subs?.delete(listener);
      if (subs && subs.size === 0) {
        this.listeners.delete(sessionId);
      }
    };
  }

  clear(): void {
    this.sessions.clear();
    this.listeners.clear();
    metrics.setSessionCount(0);
  }
}

export const sessionManager = new SessionManager();
