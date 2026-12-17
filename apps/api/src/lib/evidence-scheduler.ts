import { eq } from 'drizzle-orm';
import type { DatabaseContext } from '../db/client.js';
import { careerProfiles } from '../db/schema.js';
import { checkPublicUrlReachable, type SsrfCheckerDeps } from './ssrf.js';

export interface SweepSummary {
  checkedCount: number;
  brokenCount: number;
}

export async function sweepProfileEvidenceLinks(
  dbCtx: DatabaseContext,
  careerProfileId: string,
  deps: SsrfCheckerDeps = {},
): Promise<SweepSummary> {
  const rows = await dbCtx.db
    .select()
    .from(careerProfiles)
    .where(eq(careerProfiles.id, careerProfileId))
    .limit(1);
  const cp = rows[0];
  if (!cp) return { checkedCount: 0, brokenCount: 0 };

  const evidenceList = [...(cp.doc.evidence ?? [])];
  let checkedCount = 0;
  let brokenCount = 0;
  let dirty = false;

  for (let i = 0; i < evidenceList.length; i += 1) {
    const ev = evidenceList[i]!;
    if (ev.kind !== 'link' || !ev.url) continue;
    checkedCount += 1;
    const res = await checkPublicUrlReachable(ev.url, deps);
    const nowIso = new Date().toISOString();
    if (res.ok) {
      evidenceList[i] = {
        ...ev,
        trustLevel: ev.trustLevel < 2 ? 2 : ev.trustLevel,
        checkStatus: 'ok',
        lastCheckedAt: nowIso,
        checkedTitle: res.title ?? ev.checkedTitle,
      };
    } else {
      brokenCount += 1;
      evidenceList[i] = {
        ...ev,
        checkStatus: 'broken',
        lastCheckedAt: nowIso,
      };
    }
    dirty = true;
  }

  if (dirty) {
    await dbCtx.db
      .update(careerProfiles)
      .set({
        doc: { ...cp.doc, evidence: evidenceList },
        updatedAt: new Date(),
      })
      .where(eq(careerProfiles.id, cp.id));
  }

  return { checkedCount, brokenCount };
}

export function startEvidenceScheduler(dbCtx: DatabaseContext): () => void {
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return () => {};
  }
  // Background periodic check every 30 minutes
  const handle = setInterval(async () => {
    try {
      const profiles = await dbCtx.db
        .select({ id: careerProfiles.id })
        .from(careerProfiles)
        .limit(50);
      for (const p of profiles) {
        await sweepProfileEvidenceLinks(dbCtx, p.id);
      }
    } catch {
      // swallow scheduler error so background loop never crashes API
    }
  }, 30 * 60 * 1000);
  if (typeof handle.unref === 'function') handle.unref();
  return () => clearInterval(handle);
}
