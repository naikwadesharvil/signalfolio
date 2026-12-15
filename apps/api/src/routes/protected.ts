import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  PortfolioDocSchema,
  createDefaultPortfolioDoc,
} from '@signalfolio/schema';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import {
  careerProfileRevisions,
  careerProfiles,
  portfolios,
  sourceDocuments,
} from '../db/schema.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';

const CreatePortfolioSchema = z.object({
  title: z.string().min(1).max(120),
  subdomain: z
    .string()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  templateKey: z.enum(['constellation', 'path', 'gallery']).default('constellation'),
});

export function createProtectedRoutes(dbCtx: DatabaseContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/career-profile', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = rows[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const revisions = await dbCtx.db
      .select({
        id: careerProfileRevisions.id,
        source: careerProfileRevisions.source,
        createdAt: careerProfileRevisions.createdAt,
      })
      .from(careerProfileRevisions)
      .where(
        and(
          eq(careerProfileRevisions.careerProfileId, row.id),
          eq(careerProfileRevisions.userId, user.id),
        ),
      );

    return c.json({ careerProfile: row, revisions });
  });

  router.put('/career-profile', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = CareerProfileDocSchema.safeParse(body?.doc ?? body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existing = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);

    const row = existing[0];
    if (!row) {
      return c.json({ error: 'not_found' }, 404);
    }

    const [updated] = await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: parsed.data,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(careerProfiles.id, row.id), eq(careerProfiles.userId, user.id)))
      .returning();

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: row.id,
      userId: user.id,
      doc: parsed.data,
      source: typeof body?.source === 'string' ? body.source : 'edit',
    });

    return c.json({ careerProfile: updated });
  });

  router.get('/portfolios', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.userId, user.id));
    return c.json({ portfolios: rows });
  });

  router.get('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const rows = await dbCtx.db
      .select()
      .from(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .limit(1);
    if (!rows[0]) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ portfolio: rows[0] });
  });

  router.post('/portfolios', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.json().catch(() => null);
    const parsed = CreatePortfolioSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    const existingSub = await dbCtx.db
      .select()
      .from(portfolios)
      .where(eq(portfolios.subdomain, parsed.data.subdomain))
      .limit(1);
    if (existingSub.length > 0) {
      return c.json({ error: 'subdomain_taken' }, 409);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, user.id))
      .limit(1);
    const cp = cpRows[0];
    if (!cp) {
      return c.json({ error: 'career_profile_missing' }, 400);
    }

    const [created] = await dbCtx.db
      .insert(portfolios)
      .values({
        userId: user.id,
        careerProfileId: cp.id,
        title: parsed.data.title,
        subdomain: parsed.data.subdomain,
        draftDoc: createDefaultPortfolioDoc(parsed.data.title, parsed.data.templateKey),
        settings: { qualityOverride: 'auto', enable3D: true },
        status: 'draft',
      })
      .returning();

    return c.json({ portfolio: created }, 201);
  });

  router.put('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsedDoc = PortfolioDocSchema.safeParse(body?.draftDoc ?? body);
    if (!parsedDoc.success) {
      return c.json({ error: 'validation_error', issues: parsedDoc.error.issues }, 400);
    }

    const [updated] = await dbCtx.db
      .update(portfolios)
      .set({
        title: parsedDoc.data.title,
        draftDoc: parsedDoc.data,
        updatedAt: new Date(),
      })
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();

    if (!updated) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ portfolio: updated });
  });

  router.delete('/portfolios/:id', async (c) => {
    const user = requireAuth(c);
    const id = c.req.param('id');
    const deleted = await dbCtx.db
      .delete(portfolios)
      .where(and(eq(portfolios.id, id), eq(portfolios.userId, user.id)))
      .returning();
    if (deleted.length === 0) {
      return c.json({ error: 'not_found' }, 404);
    }
    return c.json({ ok: true });
  });

  router.get('/source-documents', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select()
      .from(sourceDocuments)
      .where(eq(sourceDocuments.userId, user.id));
    return c.json({ sourceDocuments: rows });
  });

  return router;
}
