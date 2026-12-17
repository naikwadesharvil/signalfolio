import crypto from 'node:crypto';
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { EvidenceItem } from '@signalfolio/schema';
import type { DatabaseContext } from '../db/client.js';
import {
  assets,
  careerProfiles,
  evidenceEndorsements,
  integrations,
  portfolioSnapshots,
  portfolios,
} from '../db/schema.js';
import { generateOpaqueToken, hashToken } from '../auth/crypto.js';
import { requireAuth, type AppEnv } from '../auth/middleware.js';
import type { StorageAdapter } from '../storage/adapter.js';
import { sanitizeAndValidateEvidenceUpload } from '../lib/exif-strip.js';
import { checkPublicUrlReachable } from '../lib/ssrf.js';
import { checkGithubRepoOwnership } from '../import/github.js';
import { sweepProfileEvidenceLinks } from '../lib/evidence-scheduler.js';
import { realtimeBus } from '../realtime/bus.js';

const SubmitEndorsementSchema = z.object({
  endorserName: z.string().trim().min(2).max(80),
  relation: z.string().trim().max(80).default(''),
  note: z.string().trim().max(400).default(''),
});

const CheckSingleSchema = z.object({
  url: z.string().url().optional(),
});

export function createEvidenceRoutes(
  dbCtx: DatabaseContext,
  storage: StorageAdapter,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  async function getOwnProfileRow(userId: string) {
    const rows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  }

  router.post('/api/evidence/upload', async (c) => {
    const user = requireAuth(c);
    const body = await c.req.parseBody();
    const fileField = body['file'];
    const titleRaw = typeof body['title'] === 'string' ? body['title'].trim() : '';

    if (!(fileField instanceof File)) {
      return c.json({ error: 'validation_error', message: 'Attach a PNG, JPEG, WebP, or PDF file.' }, 400);
    }

    const buf = new Uint8Array(await fileField.arrayBuffer());
    const safeTitle = (titleRaw || fileField.name || 'Evidence file').slice(0, 140);
    const validated = sanitizeAndValidateEvidenceUpload(buf, fileField.type, safeTitle);
    if (!validated.ok) {
      return c.json({ error: 'invalid_file', message: validated.reason }, 400);
    }

    const sha256 = crypto.createHash('sha256').update(validated.file.cleanBytes).digest('hex');
    const storageKey = `evidence/${user.id}/${Date.now()}-${sha256.slice(0, 12)}.${validated.file.kind}`;
    await storage.put(storageKey, validated.file.cleanBytes, { contentType: validated.file.mime });

    const [assetRow] = await dbCtx.db
      .insert(assets)
      .values({
        userId: user.id,
        storagePath: storageKey,
        mime: validated.file.mime,
        bytes: validated.file.cleanBytes.byteLength,
        altText: safeTitle,
        sha256,
      })
      .returning();

    const evItem: EvidenceItem = {
      id: `ev-${assetRow!.id.slice(0, 12)}`,
      kind: validated.file.kind === 'pdf' ? 'pdf' : 'image',
      title: safeTitle,
      url: `/api/evidence/asset/${assetRow!.id}`,
      assetId: assetRow!.id,
      thumbnailDataUrl: validated.file.thumbnailDataUrl,
      mime: validated.file.mime,
      bytes: validated.file.cleanBytes.byteLength,
      trustLevel: 1,
      checkStatus: 'ok',
      lastCheckedAt: new Date().toISOString(),
      sourceMeta: `Uploaded ${validated.file.kind.toUpperCase()} · metadata stripped`,
      createdAt: new Date().toISOString(),
    };

    const cp = await getOwnProfileRow(user.id);
    if (cp) {
      const nextEvidence = [...(cp.doc.evidence ?? []), evItem];
      await dbCtx.db
        .update(careerProfiles)
        .set({
          doc: { ...cp.doc, evidence: nextEvidence },
          updatedAt: new Date(),
        })
        .where(eq(careerProfiles.id, cp.id));
    }

    return c.json({ evidence: evItem, assetId: assetRow!.id }, 201);
  });

  router.get('/api/evidence/asset/:assetId', async (c) => {
    const assetId = c.req.param('assetId');
    const rows = await dbCtx.db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);

    // Owner always allowed; otherwise only allowed if referenced in a published snapshot
    const currentUser = c.get('user');
    if (!currentUser || currentUser.id !== row.userId) {
      const pubSnaps = await dbCtx.db
        .select({ doc: portfolios.status, manifest: portfolioSnapshots.renderManifest })
        .from(portfolioSnapshots)
        .innerJoin(portfolios, eq(portfolios.currentSnapshotId, portfolioSnapshots.id))
        .where(eq(portfolios.userId, row.userId))
        .limit(10);
      const isPublic = pubSnaps.some((s) => JSON.stringify(s.manifest).includes(assetId));
      if (!isPublic) {
        return c.json({ error: 'forbidden' }, 403);
      }
    }

    const stored = await storage.get(row.storagePath);
    if (!stored) return c.json({ error: 'not_found' }, 404);

    c.header('Content-Type', row.mime);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'private, max-age=3600');
    if (row.mime === 'application/pdf') {
      // Never execute or render PDF inline
      c.header('Content-Disposition', `attachment; filename="evidence-${row.id.slice(0, 8)}.pdf"`);
      c.header('Content-Security-Policy', "sandbox; default-src 'none'");
    }
    return c.body(stored.body as Uint8Array<ArrayBuffer>);
  });

  router.post('/api/evidence/:id/check', async (c) => {
    const user = requireAuth(c);
    const evidenceId = c.req.param('id');
    const cp = await getOwnProfileRow(user.id);
    if (!cp) return c.json({ error: 'not_found' }, 404);

    const body = await c.req.json().catch(() => ({}));
    const parsed = CheckSingleSchema.safeParse(body);
    const list = [...(cp.doc.evidence ?? [])];
    const idx = list.findIndex((e) => e.id === evidenceId);
    if (idx === -1) return c.json({ error: 'not_found' }, 404);

    const target = list[idx]!;
    const urlToCheck = (parsed.success && parsed.data.url ? parsed.data.url : target.url) ?? '';
    if (!urlToCheck) {
      return c.json({ error: 'no_url', message: 'Evidence item has no URL to check.' }, 400);
    }

    const reach = await checkPublicUrlReachable(urlToCheck);
    const nowIso = new Date().toISOString();
    let nextLevel = target.trustLevel;
    let sourceMeta = target.sourceMeta;

    if (reach.ok) {
      nextLevel = target.trustLevel < 2 ? 2 : target.trustLevel;
      // Attempt source-confirmation (Trust level 3) if GitHub repo & user has a linked GitHub handle
      const ghIntegration = await dbCtx.db
        .select({ externalId: integrations.externalId })
        .from(integrations)
        .where(and(eq(integrations.userId, user.id), eq(integrations.provider, 'github')))
        .limit(1);
      const profileGhLink = cp.doc.basics.links.find(
        (l) => l.kind === 'github' || l.url.includes('github.com/'),
      );
      const handleFromLink = profileGhLink?.url.split('github.com/')[1]?.split('/')[0] ?? '';
      const ghHandle = ghIntegration[0]?.externalId || handleFromLink;

      if (urlToCheck.toLowerCase().includes('github.com/') && ghHandle) {
        const ghCheck = await checkGithubRepoOwnership(urlToCheck, ghHandle);
        if (ghCheck.confirmed && nextLevel < 3) {
          nextLevel = 3;
          sourceMeta = ghCheck.detail;
        }
      }
    }

    const updated: EvidenceItem = {
      ...target,
      url: urlToCheck,
      trustLevel: nextLevel,
      checkStatus: reach.ok ? 'ok' : 'broken',
      lastCheckedAt: nowIso,
      checkedTitle: reach.title ?? target.checkedTitle,
      sourceMeta: reach.ok ? sourceMeta : reach.error ?? 'Unreachable link',
    };
    list[idx] = updated;

    await dbCtx.db
      .update(careerProfiles)
      .set({ doc: { ...cp.doc, evidence: list }, updatedAt: new Date() })
      .where(eq(careerProfiles.id, cp.id));

    realtimeBus.publish(`user:${user.id}`, 'evidence.checked', {
      evidenceId: updated.id,
      trustLevel: updated.trustLevel,
      checkStatus: updated.checkStatus,
    });

    return c.json({ evidence: updated, check: reach });
  });

  router.post('/api/evidence/check-all', async (c) => {
    const user = requireAuth(c);
    const cp = await getOwnProfileRow(user.id);
    if (!cp) return c.json({ error: 'not_found' }, 404);
    const summary = await sweepProfileEvidenceLinks(dbCtx, cp.id);
    const fresh = await getOwnProfileRow(user.id);
    return c.json({ summary, evidence: fresh?.doc.evidence ?? [] });
  });

  router.post('/api/evidence/:id/endorse-link', async (c) => {
    const user = requireAuth(c);
    const evidenceId = c.req.param('id');
    const cp = await getOwnProfileRow(user.id);
    if (!cp) return c.json({ error: 'not_found' }, 404);
    const ev = (cp.doc.evidence ?? []).find((e) => e.id === evidenceId);
    if (!ev) return c.json({ error: 'not_found' }, 404);

    const rawToken = `sf_end_${generateOpaqueToken(18)}`;
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    await dbCtx.db.insert(evidenceEndorsements).values({
      userId: user.id,
      careerProfileId: cp.id,
      evidenceId,
      tokenHash,
      tokenPreview: `${rawToken.slice(0, 10)}…${rawToken.slice(-4)}`,
      itemTitle: ev.title,
      status: 'pending',
      expiresAt,
    });

    return c.json(
      {
        endorsePath: `/endorse/${rawToken}`,
        tokenPreview: `${rawToken.slice(0, 10)}…${rawToken.slice(-4)}`,
        expiresAt: expiresAt.toISOString(),
      },
      201,
    );
  });

  router.get('/api/evidence/endorsements', async (c) => {
    const user = requireAuth(c);
    const rows = await dbCtx.db
      .select({
        id: evidenceEndorsements.id,
        evidenceId: evidenceEndorsements.evidenceId,
        tokenPreview: evidenceEndorsements.tokenPreview,
        itemTitle: evidenceEndorsements.itemTitle,
        endorserName: evidenceEndorsements.endorserName,
        relation: evidenceEndorsements.relation,
        status: evidenceEndorsements.status,
        endorsedAt: evidenceEndorsements.endorsedAt,
        expiresAt: evidenceEndorsements.expiresAt,
      })
      .from(evidenceEndorsements)
      .where(eq(evidenceEndorsements.userId, user.id))
      .orderBy(desc(evidenceEndorsements.createdAt));

    return c.json({ endorsements: rows });
  });

  router.get('/api/public/endorse/:token', async (c) => {
    const token = c.req.param('token');
    const rows = await dbCtx.db
      .select()
      .from(evidenceEndorsements)
      .where(eq(evidenceEndorsements.tokenHash, hashToken(token)))
      .limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);
    if (row.expiresAt.getTime() < Date.now()) {
      return c.json({ error: 'expired' }, 410);
    }

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, row.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    const ev = (cp?.doc.evidence ?? []).find((e) => e.id === row.evidenceId);

    return c.json({
      candidateName: cp?.doc.basics.name ?? 'Candidate',
      itemTitle: ev?.title || row.itemTitle,
      itemUrl: ev?.url ?? null,
      status: row.status,
      endorserName: row.endorserName,
      endorsedAt: row.endorsedAt,
      disclaimer:
        'Endorsements display the self-declared name entered on this form with "(identity not verified)".',
    });
  });

  router.post('/api/public/endorse/:token', async (c) => {
    const token = c.req.param('token');
    const tokenHash = hashToken(token);
    const rows = await dbCtx.db
      .select()
      .from(evidenceEndorsements)
      .where(eq(evidenceEndorsements.tokenHash, tokenHash))
      .limit(1);
    const row = rows[0];
    if (!row) return c.json({ error: 'not_found' }, 404);
    if (row.status === 'endorsed') {
      return c.json({ error: 'already_used', message: 'This one-time endorsement link has already been confirmed.' }, 409);
    }
    if (row.status === 'revoked' || row.expiresAt.getTime() < Date.now()) {
      return c.json({ error: 'expired' }, 410);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = SubmitEndorsementSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: 'validation_error', issues: parsed.error.issues }, 400);
    }

    // Strip any HTML characters to guarantee plain-text storage only
    const cleanName = parsed.data.endorserName.replace(/[<>]/g, '');
    const cleanRelation = parsed.data.relation.replace(/[<>]/g, '');
    const cleanNote = parsed.data.note.replace(/[<>]/g, '');
    const endorsedAt = new Date();

    await dbCtx.db
      .update(evidenceEndorsements)
      .set({
        endorserName: cleanName,
        relation: cleanRelation,
        note: cleanNote,
        status: 'endorsed',
        endorsedAt,
      })
      .where(eq(evidenceEndorsements.id, row.id));

    const cpRows = await dbCtx.db
      .select()
      .from(careerProfiles)
      .where(eq(careerProfiles.id, row.careerProfileId))
      .limit(1);
    const cp = cpRows[0];
    if (cp) {
      const nextEvidence = (cp.doc.evidence ?? []).map((ev) =>
        ev.id === row.evidenceId
          ? {
              ...ev,
              trustLevel: 4 as const,
              checkStatus: 'ok' as const,
              endorsement: {
                endorserName: cleanName,
                relation: cleanRelation,
                note: cleanNote,
                endorsedAt: endorsedAt.toISOString(),
              },
            }
          : ev,
      );
      await dbCtx.db
        .update(careerProfiles)
        .set({ doc: { ...cp.doc, evidence: nextEvidence }, updatedAt: new Date() })
        .where(eq(careerProfiles.id, cp.id));
      realtimeBus.publish(`user:${cp.userId}`, 'evidence.checked', {
        evidenceId: row.evidenceId,
        trustLevel: 4,
        checkStatus: 'ok',
        endorsedBy: cleanName,
      });
    }

    return c.json({
      ok: true,
      trustLabel: `Endorsed by ${cleanName}, identity not verified`,
    });
  });

  return router;
}
