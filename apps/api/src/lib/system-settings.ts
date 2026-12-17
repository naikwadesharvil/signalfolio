import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DatabaseContext } from '../db/client.js';
import { systemMeta, templates } from '../db/schema.js';

export const FeatureSwitchesSchema = z.object({
  signupsEnabled: z.boolean(),
  aiEnabled: z.boolean(),
  enabledTemplates: z.object({
    cinematic: z.boolean().default(true),
    constellation: z.boolean(),
    path: z.boolean(),
    gallery: z.boolean(),
  }),
});

export type FeatureSwitches = z.infer<typeof FeatureSwitchesSchema>;

export const DEFAULT_FEATURE_SWITCHES: FeatureSwitches = {
  signupsEnabled: true,
  aiEnabled: true,
  enabledTemplates: {
    cinematic: true,
    constellation: true,
    path: true,
    gallery: true,
  },
};

export const QuotaOverridesSchema = z.object({
  freeMonthlyCalls: z.number().int().min(0).max(50000),
  proMonthlyCalls: z.number().int().min(0).max(500000),
});

export type QuotaOverrides = z.infer<typeof QuotaOverridesSchema>;

export const DEFAULT_QUOTA_OVERRIDES: QuotaOverrides = {
  freeMonthlyCalls: 25,
  proMonthlyCalls: 250,
};

export function isDemoLoginEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.ALLOW_DEMO_LOGIN === 'true';
}

async function readJsonMeta<T>(
  dbCtx: DatabaseContext,
  key: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  fallback: T,
): Promise<T> {
  try {
    const rows = await dbCtx.db.select().from(systemMeta).where(eq(systemMeta.key, key)).limit(1);
    const raw = rows[0]?.value;
    if (!raw) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

async function writeJsonMeta(dbCtx: DatabaseContext, key: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value);
  const existing = await dbCtx.db.select().from(systemMeta).where(eq(systemMeta.key, key)).limit(1);
  if (existing.length === 0) {
    await dbCtx.db.insert(systemMeta).values({ key, value: serialized });
  } else {
    await dbCtx.db
      .update(systemMeta)
      .set({ value: serialized, updatedAt: new Date() })
      .where(eq(systemMeta.key, key));
  }
}

export async function getFeatureSwitches(dbCtx: DatabaseContext): Promise<FeatureSwitches> {
  return readJsonMeta(dbCtx, 'feature_switches', FeatureSwitchesSchema, DEFAULT_FEATURE_SWITCHES);
}

export async function updateFeatureSwitches(
  dbCtx: DatabaseContext,
  next: FeatureSwitches,
): Promise<FeatureSwitches> {
  const parsed = FeatureSwitchesSchema.parse(next);
  await writeJsonMeta(dbCtx, 'feature_switches', parsed);

  // Keep templates.isActive synchronized with feature switches
  for (const [key, active] of Object.entries(parsed.enabledTemplates)) {
    await dbCtx.db.update(templates).set({ isActive: active }).where(eq(templates.key, key));
  }
  return parsed;
}

export async function getQuotaOverrides(dbCtx: DatabaseContext): Promise<QuotaOverrides> {
  return readJsonMeta(dbCtx, 'quota_overrides', QuotaOverridesSchema, DEFAULT_QUOTA_OVERRIDES);
}

export async function updateQuotaOverrides(
  dbCtx: DatabaseContext,
  next: QuotaOverrides,
): Promise<QuotaOverrides> {
  const parsed = QuotaOverridesSchema.parse(next);
  await writeJsonMeta(dbCtx, 'quota_overrides', parsed);
  return parsed;
}
