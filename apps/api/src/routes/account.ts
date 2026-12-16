import { Hono } from 'hono';
import { deleteCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { toJsonResume } from '@signalfolio/schema';
import type { DatabaseContext } from '../db/client.js';
import {
  aiRuns,
  auditLog,
  careerProfiles,
  portfolioSnapshots,
  portfolios,
  profiles,
  sessions,
  shareLinks,
  users,
} from '../db/schema.js';
import type { StorageAdapter } from '../storage/adapter.js';
import {
  AuthRequiredError,
  SESSION_COOKIE_NAME,
  requireAuth,
  type AppEnv,
} from '../auth/middleware.js';

const UpdateProfileSchema = z.object({
  name: z.string().min(1).max(100),
});

export function createAccountRoutes(dbCtx: DatabaseContext, storage: StorageAdapter): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.put('/profile', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const cleanName = parsed.data.name.trim();
    await dbCtx.db.update(users).set({ name: cleanName }).where(eq(users.id, user.id));
    await dbCtx.db
      .update(profiles)
      .set({ displayName: cleanName })
      .where(eq(profiles.userId, user.id));

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'account.profile_update',
      target: user.id,
      meta: { name: cleanName },
    });

    return c.json({ ok: true, name: cleanName });
  });

  router.get('/export', async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new AuthRequiredError();
    }
    const [profRows, cpRows, portRows, snapRows, linkRows, aiRows, logRows] = await Promise.all([
      dbCtx.db.select().from(profiles).where(eq(profiles.userId, user.id)),
      dbCtx.db.select().from(careerProfiles).where(eq(careerProfiles.userId, user.id)),
      dbCtx.db.select().from(portfolios).where(eq(portfolios.userId, user.id)),
      dbCtx.db.select().from(portfolioSnapshots).where(eq(portfolioSnapshots.userId, user.id)),
      dbCtx.db
        .select({
          id: shareLinks.id,
          portfolioId: shareLinks.portfolioId,
          label: shareLinks.label,
          mode: shareLinks.mode,
          expiresAt: shareLinks.expiresAt,
          revokedAt: shareLinks.revokedAt,
          createdAt: shareLinks.createdAt,
        })
        .from(shareLinks)
        .where(eq(shareLinks.userId, user.id)),
      dbCtx.db.select().from(aiRuns).where(eq(aiRuns.userId, user.id)),
      dbCtx.db.select().from(auditLog).where(eq(auditLog.userId, user.id)),
    ]);

    const cp = cpRows[0];
    const archive = {
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        email: user.email,
        name: user.name,
        profile: profRows[0] ?? null,
      },
      careerProfile: cp ?? null,
      jsonResume: cp ? toJsonResume(cp.doc) : null,
      portfolios: portRows,
      snapshots: snapRows,
      shareLinks: linkRows,
      aiRuns: aiRows,
      auditLog: logRows,
    };

    c.header('Content-Disposition', 'attachment; filename="signalfolio-account-export.json"');
    return c.json(archive);
  });

  router.delete('/', async (c) => {
    const user = requireAuth(c);
    if (user.isDemo) {
      return c.json(
        { error: 'demo_protected', message: 'The shared Demo workspace cannot be deleted.' },
        400,
      );
    }

    const now = new Date();
    // 1. Soft-delete user, revoke sessions & share links, and unpublish all portfolios
    await dbCtx.db.update(users).set({ deletedAt: now }).where(eq(users.id, user.id));
    await dbCtx.db.delete(sessions).where(eq(sessions.userId, user.id));
    await dbCtx.db
      .update(shareLinks)
      .set({ revokedAt: now })
      .where(eq(shareLinks.userId, user.id));
    await dbCtx.db
      .update(portfolios)
      .set({ status: 'draft', currentSnapshotId: null, updatedAt: now })
      .where(eq(portfolios.userId, user.id));

    // 2. Purge stored files owned by user
    const userFiles = await storage.list(`imports/${user.id}/`);
    for (const key of userFiles) {
      await storage.delete(key);
    }

    await dbCtx.db.insert(auditLog).values({
      userId: user.id,
      action: 'account.delete',
      target: user.id,
      meta: { purgedFiles: userFiles.length },
    });

    deleteCookie(c, SESSION_COOKIE_NAME, { path: '/' });
    return c.json({ ok: true, deletedAt: now.toISOString() });
  });

  return router;
}
