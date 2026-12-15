import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import type { DatabaseContext } from '../db/client.js';
import { profiles, sessions, users } from '../db/schema.js';
import { hashToken } from './crypto.js';

export const SESSION_COOKIE_NAME = 'sf_session';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  handle: string;
  plan: string;
  intakeRole: string;
  isDemo: boolean;
}

export type AppEnv = {
  Variables: {
    user: AuthUser | null;
  };
};

export function createSessionMiddleware(dbCtx: DatabaseContext) {
  return async (c: Context<AppEnv>, next: Next) => {
    const rawToken = getCookie(c, SESSION_COOKIE_NAME);
    if (!rawToken) {
      c.set('user', null);
      await next();
      return;
    }

    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const rows = await dbCtx.db
      .select({
        userId: users.id,
        email: users.email,
        name: users.name,
        isDemo: users.isDemo,
        handle: profiles.handle,
        plan: profiles.plan,
        intakeRole: profiles.intakeRole,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          gt(sessions.expiresAt, now),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      c.set('user', null);
      await next();
      return;
    }

    c.set('user', {
      id: row.userId,
      email: row.email,
      name: row.name,
      handle: row.handle,
      plan: row.plan,
      intakeRole: row.intakeRole,
      isDemo: row.isDemo,
    });

    await next();
  };
}

export function requireAuth(c: Context<AppEnv>): AuthUser {
  const user = c.get('user');
  if (!user) {
    throw new AuthRequiredError();
  }
  return user;
}

export class AuthRequiredError extends Error {
  constructor() {
    super('Authentication required');
    this.name = 'AuthRequiredError';
  }
}
