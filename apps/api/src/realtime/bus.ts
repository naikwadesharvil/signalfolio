export type RealtimeEventType =
  | 'profile.changed'
  | 'publish.completed'
  | 'parse.progress'
  | 'analytics.tick'
  | 'comment.added'
  | 'comment.resolved'
  | 'evidence.checked';

export interface RealtimeEnvelope {
  id: string;
  seq: number;
  channel: string;
  type: RealtimeEventType;
  data: Record<string, unknown>;
  timestamp: string;
}

export type RealtimeListener = (event: RealtimeEnvelope) => void;

/**
 * Abstract transport contract for multi-node or local realtime fan-out.
 *
 * Production deployment adapters (implemented against this same interface):
 * 1. Postgres LISTEN/NOTIFY (`PostgresNotifyRealtimeBus`):
 *    - `publish()` issues `SELECT pg_notify('sf_realtime', JSON.stringify(envelope))`
 *      inside the same transaction or after commit.
 *    - Each API instance maintains one `pg` client running `LISTEN sf_realtime` and
 *      routes received envelopes to local SSE listeners.
 * 2. Redis Pub/Sub (`RedisRealtimeBus`):
 *    - `publish()` runs `PUBLISH sf:rt:<channel> <json>` + `XADD ... MAXLEN ~ 120` for replay.
 *    - Subscribers fan out through Redis `PSUBSCRIBE sf:rt:*`.
 * 3. Cloudflare Durable Objects (`DurableObjectRealtimeBus`):
 *    - `publish()` posts to the channel's Durable Object stub, which pushes directly to
 *      connected `TransformStream` SSE writers and stores recent ring history in DO storage.
 */
export interface RealtimeBus {
  readonly adapterName: 'in-process' | 'postgres-notify' | 'redis-pubsub' | 'durable-objects';
  publish(channel: string, type: RealtimeEventType, data: Record<string, unknown>): RealtimeEnvelope;
  subscribe(channel: string, listener: RealtimeListener): () => void;
  replaySince(channel: string, lastEventId: string | undefined | null): RealtimeEnvelope[];
  activeListenerCount(channel?: string): number;
  clearForTests(): void;
}

const MAX_BUFFER_PER_CHANNEL = 120;

export class InProcessRealtimeBus implements RealtimeBus {
  readonly adapterName = 'in-process' as const;
  private seq = 0;
  private readonly channels = new Map<string, Set<RealtimeListener>>();
  private readonly buffers = new Map<string, RealtimeEnvelope[]>();

  publish(
    channel: string,
    type: RealtimeEventType,
    data: Record<string, unknown>,
  ): RealtimeEnvelope {
    this.seq += 1;
    const envelope: RealtimeEnvelope = {
      id: `${this.seq}`,
      seq: this.seq,
      channel,
      type,
      data,
      timestamp: new Date().toISOString(),
    };

    const buf = this.buffers.get(channel) ?? [];
    buf.push(envelope);
    if (buf.length > MAX_BUFFER_PER_CHANNEL) {
      buf.splice(0, buf.length - MAX_BUFFER_PER_CHANNEL);
    }
    this.buffers.set(channel, buf);

    const subs = this.channels.get(channel);
    if (subs) {
      for (const fn of [...subs]) {
        try {
          fn(envelope);
        } catch {
          // Never allow a dead consumer callback to break fan-out
        }
      }
    }
    return envelope;
  }

  subscribe(channel: string, listener: RealtimeListener): () => void {
    let set = this.channels.get(channel);
    if (!set) {
      set = new Set();
      this.channels.set(channel, set);
    }
    set.add(listener);

    return () => {
      const current = this.channels.get(channel);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.channels.delete(channel);
      }
    };
  }

  replaySince(channel: string, lastEventId: string | undefined | null): RealtimeEnvelope[] {
    if (!lastEventId) return [];
    const parsed = Number.parseInt(lastEventId.split('-')[0] ?? '', 10);
    if (!Number.isFinite(parsed)) return [];
    const buf = this.buffers.get(channel) ?? [];
    return buf.filter((ev) => ev.seq > parsed);
  }

  activeListenerCount(channel?: string): number {
    if (channel) {
      return this.channels.get(channel)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.channels.values()) {
      total += set.size;
    }
    return total;
  }

  clearForTests(): void {
    this.channels.clear();
    this.buffers.clear();
    this.seq = 0;
  }
}

export const realtimeBus: RealtimeBus = new InProcessRealtimeBus();
