import {
  CareerProfileDocSchema,
  makeProvenance,
  type CareerProfileDoc,
} from '@signalfolio/schema';

export type MergeSection =
  | 'basics'
  | 'experience'
  | 'projects'
  | 'activities'
  | 'skills'
  | 'education'
  | 'awards';

export type MergeChangeType = 'new' | 'changed' | 'removed';

export interface ProfileDiffOp {
  opId: string;
  section: MergeSection;
  changeType: MergeChangeType;
  label: string;
  existingSummary?: string;
  incomingSummary?: string;
  defaultAccept: boolean;
  existingIndex?: number;
  incomingIndex?: number;
}

function normKey(parts: Array<string | undefined>): string {
  return parts
    .map((p) => (p ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean)
    .join('|');
}

export function computeProfileMergeDiff(
  existing: CareerProfileDoc,
  incoming: CareerProfileDoc,
): {
  ops: ProfileDiffOp[];
  summary: { new: number; changed: number; removed: number };
} {
  const ops: ProfileDiffOp[] = [];

  // Basics
  const basicsChangedFields: string[] = [];
  if (incoming.basics.headline.trim() && incoming.basics.headline.trim() !== existing.basics.headline.trim()) {
    basicsChangedFields.push('headline');
  }
  if (incoming.basics.summary.trim() && incoming.basics.summary.trim() !== existing.basics.summary.trim()) {
    basicsChangedFields.push('summary');
  }
  if ((incoming.basics.location ?? '').trim() && (incoming.basics.location ?? '').trim() !== (existing.basics.location ?? '').trim()) {
    basicsChangedFields.push('location');
  }
  if (basicsChangedFields.length > 0) {
    ops.push({
      opId: 'basics:profile',
      section: 'basics',
      changeType: 'changed',
      label: `Profile header (${basicsChangedFields.join(', ')})`,
      existingSummary: `${existing.basics.headline || 'No headline'} — ${existing.basics.location || ''}`.trim(),
      incomingSummary: `${incoming.basics.headline || 'No headline'} — ${incoming.basics.location || ''}`.trim(),
      defaultAccept: false,
    });
  }

  const diffArraySection = <T>(opts: {
    section: Exclude<MergeSection, 'basics'>;
    existingItems: T[];
    incomingItems: T[];
    keyOf: (item: T) => string;
    labelOf: (item: T) => string;
    summaryOf: (item: T) => string;
    changedCheck: (a: T, b: T) => boolean;
  }) => {
    const usedExisting = new Set<number>();

    opts.incomingItems.forEach((inc, incIdx) => {
      const k = opts.keyOf(inc);
      const exIdx = opts.existingItems.findIndex((ex, idx) => !usedExisting.has(idx) && opts.keyOf(ex) === k);
      if (exIdx === -1) {
        ops.push({
          opId: `${opts.section}:new:${incIdx}`,
          section: opts.section,
          changeType: 'new',
          label: opts.labelOf(inc),
          incomingSummary: opts.summaryOf(inc),
          defaultAccept: true,
          incomingIndex: incIdx,
        });
      } else {
        usedExisting.add(exIdx);
        const ex = opts.existingItems[exIdx]!;
        if (opts.changedCheck(ex, inc)) {
          ops.push({
            opId: `${opts.section}:changed:${exIdx}:${incIdx}`,
            section: opts.section,
            changeType: 'changed',
            label: opts.labelOf(inc),
            existingSummary: opts.summaryOf(ex),
            incomingSummary: opts.summaryOf(inc),
            defaultAccept: false,
            existingIndex: exIdx,
            incomingIndex: incIdx,
          });
        }
      }
    });

    opts.existingItems.forEach((ex, exIdx) => {
      if (!usedExisting.has(exIdx)) {
        ops.push({
          opId: `${opts.section}:removed:${exIdx}`,
          section: opts.section,
          changeType: 'removed',
          label: opts.labelOf(ex),
          existingSummary: opts.summaryOf(ex),
          defaultAccept: false, // Never silently discard manual edits
          existingIndex: exIdx,
        });
      }
    });
  };

  diffArraySection({
    section: 'experience',
    existingItems: existing.experience,
    incomingItems: incoming.experience,
    keyOf: (e) => normKey([e.company, e.role]),
    labelOf: (e) => `${e.role} @ ${e.company}`,
    summaryOf: (e) =>
      `${e.startDate || '?'}–${e.current ? 'Present' : e.endDate || '?'} · ${e.highlights.map((h) => h.text).join(' ').slice(0, 120)}`,
    changedCheck: (a, b) =>
      normKey([a.summary, ...a.highlights.map((h) => h.text), a.endDate]) !==
      normKey([b.summary, ...b.highlights.map((h) => h.text), b.endDate]),
  });

  diffArraySection({
    section: 'projects',
    existingItems: existing.projects,
    incomingItems: incoming.projects,
    keyOf: (p) => normKey([p.name]),
    labelOf: (p) => p.name,
    summaryOf: (p) => `${p.tagline || p.description}`.slice(0, 120),
    changedCheck: (a, b) =>
      normKey([a.tagline, a.description, a.outcome, ...a.techStack]) !==
      normKey([b.tagline, b.description, b.outcome, ...b.techStack]),
  });

  diffArraySection({
    section: 'activities',
    existingItems: existing.activities ?? [],
    incomingItems: incoming.activities ?? [],
    keyOf: (a) => normKey([a.title, a.organization]),
    labelOf: (a) => `${a.title}${a.organization ? ` · ${a.organization}` : ''}`,
    summaryOf: (a) => `${a.type}: ${a.description}`.slice(0, 120),
    changedCheck: (a, b) =>
      normKey([a.role, a.description, a.impact, ...a.skills]) !==
      normKey([b.role, b.description, b.impact, ...b.skills]),
  });

  diffArraySection({
    section: 'skills',
    existingItems: existing.skills,
    incomingItems: incoming.skills,
    keyOf: (s) => normKey([s.name]),
    labelOf: (s) => s.name,
    summaryOf: (s) => s.category ?? 'General',
    changedCheck: (a, b) => normKey([a.category]) !== normKey([b.category]),
  });

  diffArraySection({
    section: 'education',
    existingItems: existing.education,
    incomingItems: incoming.education,
    keyOf: (ed) => normKey([ed.institution, ed.degree]),
    labelOf: (ed) => `${ed.degree} · ${ed.institution}`,
    summaryOf: (ed) => `${ed.field} (${ed.startDate ?? ''}–${ed.endDate ?? ''})`,
    changedCheck: (a, b) => normKey([a.field, a.endDate, a.gpa]) !== normKey([b.field, b.endDate, b.gpa]),
  });

  diffArraySection({
    section: 'awards',
    existingItems: existing.awards,
    incomingItems: incoming.awards,
    keyOf: (aw) => normKey([aw.title, aw.issuer]),
    labelOf: (aw) => aw.title,
    summaryOf: (aw) => `${aw.issuer}${aw.date ? ` (${aw.date})` : ''}`,
    changedCheck: (a, b) => normKey([a.date, a.summary]) !== normKey([b.date, b.summary]),
  });

  return {
    ops,
    summary: {
      new: ops.filter((o) => o.changeType === 'new').length,
      changed: ops.filter((o) => o.changeType === 'changed').length,
      removed: ops.filter((o) => o.changeType === 'removed').length,
    },
  };
}

export function applyProfileMergeDecisions(
  existing: CareerProfileDoc,
  incoming: CareerProfileDoc,
  decisions: Record<string, boolean>,
): CareerProfileDoc {
  const { ops } = computeProfileMergeDiff(existing, incoming);
  const next = structuredClone(existing);

  const accept = (op: ProfileDiffOp) => decisions[op.opId] ?? op.defaultAccept;

  const basicsOp = ops.find((o) => o.section === 'basics');
  if (basicsOp && accept(basicsOp)) {
    next.basics = {
      ...next.basics,
      headline: incoming.basics.headline || next.basics.headline,
      summary: incoming.basics.summary || next.basics.summary,
      location: incoming.basics.location || next.basics.location,
      provenance: makeProvenance('typed', { ref: 'resume-merge' }),
    };
  }

  const applySection = <T>(
    section: Exclude<MergeSection, 'basics'>,
    arr: T[],
    incomingArr: T[],
  ): T[] => {
    const out: T[] = [];
    const removedIdx = new Set<number>();
    const replacedMap = new Map<number, T>();

    for (const op of ops) {
      if (op.section !== section) continue;
      if (op.changeType === 'removed' && typeof op.existingIndex === 'number' && accept(op)) {
        removedIdx.add(op.existingIndex);
      } else if (
        op.changeType === 'changed' &&
        typeof op.existingIndex === 'number' &&
        typeof op.incomingIndex === 'number' &&
        accept(op)
      ) {
        replacedMap.set(op.existingIndex, incomingArr[op.incomingIndex]!);
      }
    }

    arr.forEach((item, idx) => {
      if (removedIdx.has(idx)) return;
      out.push(replacedMap.get(idx) ?? item);
    });

    for (const op of ops) {
      if (op.section !== section || op.changeType !== 'new') continue;
      if (typeof op.incomingIndex === 'number' && accept(op)) {
        out.push(incomingArr[op.incomingIndex]!);
      }
    }

    return out;
  };

  next.experience = applySection('experience', next.experience, incoming.experience);
  next.projects = applySection('projects', next.projects, incoming.projects);
  next.activities = applySection('activities', next.activities ?? [], incoming.activities ?? []);
  next.skills = applySection('skills', next.skills, incoming.skills);
  next.education = applySection('education', next.education, incoming.education);
  next.awards = applySection('awards', next.awards, incoming.awards);

  return CareerProfileDocSchema.parse(next);
}
