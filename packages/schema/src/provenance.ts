import { z } from 'zod';

export const ProvenanceSourceSchema = z.enum([
  'imported',
  'typed',
  'github',
  'ai-accepted',
  'ai-suggested',
  'journal',
]);

export type ProvenanceSource = z.infer<typeof ProvenanceSourceSchema>;

export const ProvenanceEntrySchema = z.object({
  source: ProvenanceSourceSchema,
  ref: z.string().optional(),
  span: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  acceptedAt: z.string().optional(),
  confirmed: z.boolean().optional(),
});

export type ProvenanceEntry = z.infer<typeof ProvenanceEntrySchema>;

export function makeProvenance(
  source: ProvenanceSource,
  extra?: Partial<Omit<ProvenanceEntry, 'source'>>,
): ProvenanceEntry[] {
  return [
    {
      source,
      acceptedAt: new Date().toISOString(),
      confirmed: source !== 'ai-suggested',
      ...extra,
    },
  ];
}
