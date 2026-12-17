import { Hono } from 'hono';
import { streamSSE, type SSEStreamingApi } from 'hono/streaming';
import { and, eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db/client.js';
import { portfolios, reviewLinks, tailoredViews } from '../db/schema.js';
import { hashToken } from '../auth/crypto.js';
import type { AppEnv } from '../auth/middleware.js';
import { realtimeBus, type RealtimeBus, type RealtimeEnvelope } from './bus.js';

const MAX_CHANNELS_PER_STREAM = 10;
const MAX_STREAMS_PER_USER = 12;

interface ActiveConnection {
  key: string;
  close: () => void;
}

const activeConnections = new Map<string, Set<ActiveConnection>>();

export function disconnectUserStreams(userId: string): void {
  const key = `user:${userId}`;
  const set = activeConnections.get(key);
  if (!set) return;
  for (const conn of [...set]) {
    conn.close();
  }
  activeConnections.delete(key);
}

export function activeStreamConnectionCount(key?: string): number {
  if (key) return activeConnections.get(key)?.size ?? 0;
  let total = 0;
  for (const set of activeConnections.values()) total += set.size;
  return total;
}

async function authorizeChannel(
  channel: string,
  user: AppEnv['Variables']['user'],
  dbCtx: DatabaseContext,
): Promise<boolean> {
  const colonIdx = channel.indexOf(':');
  if (colonIdx <= 0) return false;
  const prefix = channel.slice(0, colonIdx);
  const target = channel.slice(colonIdx + 1);
  if (!target) return false;

  if (prefix === 'user') {
    return Boolean(user && user.id === target);
  }

  if (prefix === 'portfolio') {
    if (!user) return false;
    const rows = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(and(eq(portfolios.id, target), eq(portfolios.userId, user.id)))
      .limit(1);
    return rows.length > 0;
  }

  if (prefix === 'link') {
    if (!user) return false;
    const rows = await dbCtx.db
      .select({ id: tailoredViews.id })
      .from(tailoredViews)
      .where(and(eq(tailoredViews.id, target), eq(tailoredViews.userId, user.id)))
      .limit(1);
    return rows.length > 0;
  }

  if (prefix === 'public-portfolio') {
    const rows = await dbCtx.db
      .select({ id: portfolios.id, status: portfolios.status })
      .from(portfolios)
      .where(and(eq(portfolios.subdomain, target), eq(portfolios.status, 'published')))
      .limit(1);
    return rows.length > 0;
  }

  if (prefix === 'review') {
    const rows = await dbCtx.db
      .select({ id: reviewLinks.id, revokedAt: reviewLinks.revokedAt, expiresAt: reviewLinks.expiresAt })
      .from(reviewLinks)
      .where(eq(reviewLinks.tokenHash, hashToken(target)))
      .limit(1);
    const row = rows[0];
    if (!row || row.revokedAt) return false;
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return false;
    return true;
  }

  return false;
}

export function createRealtimeRoutes(
  dbCtx: DatabaseContext,
  bus: RealtimeBus = realtimeBus,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/stream', async (c) => {
    const user = c.get('user');
    const rawChannels = (c.req.query('channels') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const uniqueChannels = [...new Set(rawChannels)].slice(0, MAX_CHANNELS_PER_STREAM);
    if (uniqueChannels.length === 0) {
      return c.json({ error: 'validation_error', message: 'Provide at least one channel.' }, 400);
    }

    for (const ch of uniqueChannels) {
      const ok = await authorizeChannel(ch, user, dbCtx);
      if (!ok) {
        return c.json(
          {
            error: user ? 'forbidden' : 'unauthorized',
            message: `Not authorized for channel "${ch}".`,
          },
          user ? 403 : 401,
        );
      }
    }

    const ownerKey = user ? `user:${user.id}` : `anon:${c.req.header('x-forwarded-for') ?? 'local'}`;
    let conns = activeConnections.get(ownerKey);
    if (!conns) {
      conns = new Set();
      activeConnections.set(ownerKey, conns);
    }
    if (conns.size >= MAX_STREAMS_PER_USER) {
      return c.json(
        { error: 'too_many_streams', message: 'Maximum concurrent realtime streams reached.' },
        429,
      );
    }

    const lastEventId = c.req.header('last-event-id') ?? c.req.query('lastEventId') ?? null;

    c.header('Cache-Control', 'no-cache, no-transform');
    c.header('X-Accel-Buffering', 'no');

    return streamSSE(c, async (stream: SSEStreamingApi) => {
      let closed = false;
      const unsubscribers: Array<() => void> = [];
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      let resolveClose!: () => void;
      const closedPromise = new Promise<void>((res) => {
        resolveClose = res;
      });

      const conn: ActiveConnection = {
        key: ownerKey,
        close: () => {
          if (closed) return;
          closed = true;
          if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
          }
          for (const unsub of unsubscribers) unsub();
          unsubscribers.length = 0;
          conns?.delete(conn);
          if (conns && conns.size === 0) activeConnections.delete(ownerKey);
          resolveClose();
        },
      };
      conns.add(conn);

      stream.onAbort(() => {
        conn.close();
      });

      const writeEnvelope = async (ev: RealtimeEnvelope) => {
        if (closed) return;
        try {
          await stream.writeSSE({
            id: ev.id,
            event: ev.type,
            data: JSON.stringify(ev),
          });
        } catch {
          conn.close();
        }
      };

      // Replay missed events if reconnecting with Last-Event-ID
      if (lastEventId) {
        const missed = uniqueChannels
          .flatMap((ch) => bus.replaySince(ch, lastEventId))
          .sort((a, b) => a.seq - b.seq);
        for (const ev of missed) {
          await writeEnvelope(ev);
        }
      }

      // Send initial ready event
      try {
        await stream.writeSSE({
          event: 'connected',
          data: JSON.stringify({ channels: uniqueChannels, adapter: bus.adapterName }),
        });
      } catch {
        conn.close();
        return;
      }

      for (const ch of uniqueChannels) {
        const unsub = bus.subscribe(ch, (ev) => {
          void writeEnvelope(ev);
        });
        unsubscribers.push(unsub);
      }

      heartbeat = setInterval(() => {
        if (closed) return;
        stream
          .writeSSE({
            event: 'ping',
            data: String(Date.now()),
          })
          .catch(() => conn.close());
      }, 15_000);

      await closedPromise;
    });
  });

  return router;
}
