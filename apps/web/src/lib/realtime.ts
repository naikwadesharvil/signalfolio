import { useEffect, useRef, useState } from 'react';
import type { CareerProfileDoc } from '@signalfolio/schema';

export interface ClientRealtimeEnvelope {
  id: string;
  seq: number;
  channel: string;
  type:
    | 'profile.changed'
    | 'publish.completed'
    | 'parse.progress'
    | 'analytics.tick'
    | 'comment.added'
    | 'comment.resolved'
    | 'evidence.checked';
  data: Record<string, unknown>;
  timestamp: string;
}

export type StreamStatus = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline';

const EVENT_TYPES = [
  'profile.changed',
  'publish.completed',
  'parse.progress',
  'analytics.tick',
  'comment.added',
  'comment.resolved',
  'evidence.checked',
] as const;

export function useChannel(
  channels: string[],
  onEvent: (envelope: ClientRealtimeEnvelope) => void,
  enabled = true,
): { status: StreamStatus; lastEventId: string | null } {
  const [status, setStatus] = useState<StreamStatus>(enabled ? 'connecting' : 'idle');
  const [lastEventId, setLastEventId] = useState<string | null>(null);
  const onEventRef = useRef(onEvent);
  const lastIdRef = useRef<string | null>(null);
  onEventRef.current = onEvent;

  const channelKey = channels.filter(Boolean).join(',');

  useEffect(() => {
    if (!enabled || !channelKey || typeof EventSource === 'undefined') {
      setStatus('idle');
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let es: EventSource | null = null;
    let timer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const qs = new URLSearchParams({ channels: channelKey });
      if (lastIdRef.current) qs.set('lastEventId', lastIdRef.current);

      es = new EventSource(`/api/realtime/stream?${qs.toString()}`, {
        withCredentials: true,
      });

      const handleTypedEvent = (raw: MessageEvent) => {
        if (raw.lastEventId) {
          lastIdRef.current = raw.lastEventId;
          setLastEventId(raw.lastEventId);
        }
        try {
          const parsed = JSON.parse(String(raw.data)) as ClientRealtimeEnvelope;
          onEventRef.current(parsed);
        } catch {
          // ignore malformed payload
        }
      };

      es.addEventListener('connected', () => {
        attempt = 0;
        if (!cancelled) setStatus('live');
      });
      es.addEventListener('ping', () => {
        if (!cancelled) setStatus('live');
      });

      for (const t of EVENT_TYPES) {
        es.addEventListener(t, handleTypedEvent);
      }

      es.onerror = () => {
        es?.close();
        es = null;
        if (cancelled) return;
        const delayMs = Math.min(20_000, 1000 * 2 ** Math.min(5, attempt));
        attempt += 1;
        setStatus('reconnecting');
        timer = window.setTimeout(connect, delayMs);
      };
    };

    const handleOnline = () => {
      attempt = 0;
      if (timer) window.clearTimeout(timer);
      connect();
    };
    const handleOffline = () => {
      es?.close();
      es = null;
      setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (timer) window.clearTimeout(timer);
      es?.close();
    };
  }, [channelKey, enabled]);

  return { status, lastEventId };
}

export interface QueuedProfileSave {
  id: string;
  doc: CareerProfileDoc;
  baseRevision?: number;
  changedSections?: string[];
  source: string;
  queuedAt: string;
}

const OFFLINE_QUEUE_KEY = 'sf_offline_profile_queue_v1';

export function readOfflineProfileQueue(): QueuedProfileSave[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedProfileSave[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineProfileSave(item: Omit<QueuedProfileSave, 'id' | 'queuedAt'>): void {
  try {
    const q = readOfflineProfileQueue();
    q.push({
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      queuedAt: new Date().toISOString(),
    });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q.slice(-10)));
  } catch {
    // ignore storage quota errors
  }
}

export async function flushOfflineProfileQueue(): Promise<{
  flushed: number;
  conflict: {
    serverRevision: number;
    serverProfile: CareerProfileDoc;
    conflictingSections: string[];
  } | null;
}> {
  const queue = readOfflineProfileQueue();
  if (queue.length === 0) return { flushed: 0, conflict: null };

  let flushed = 0;
  const remaining: QueuedProfileSave[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i]!;
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (typeof item.baseRevision === 'number') {
        headers['If-Match'] = String(item.baseRevision);
      }
      const res = await fetch('/api/career-profile', {
        method: 'PUT',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          doc: item.doc,
          baseRevision: item.baseRevision,
          changedSections: item.changedSections,
          source: item.source,
        }),
      });
      if (res.status === 409) {
        const conflictJson = (await res.json()) as {
          serverRevision: number;
          serverProfile: CareerProfileDoc;
          conflictingSections: string[];
        };
        remaining.push(...queue.slice(i + 1));
        try {
          localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
        } catch {
          // ignore
        }
        return { flushed, conflict: conflictJson };
      }
      if (res.ok) {
        flushed += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(...queue.slice(i));
      break;
    }
  }

  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
  return { flushed, conflict: null };
}
