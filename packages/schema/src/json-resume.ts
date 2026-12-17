import { z } from 'zod';
import {
  ActivityItemSchema,
  CareerProfileDocSchema,
  EvidenceItemSchema,
  SCHEMA_VERSION,
  type CareerProfileDoc,
} from './career-profile.js';
import { makeProvenance } from './provenance.js';

/**
 * JSON Resume v1.0.0 subset aligned with CareerProfileDoc for lossless "leave any time" export/import.
 */
export const JsonResumeSchema = z.object({
  $schema: z
    .string()
    .default('https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json'),
  basics: z.object({
    name: z.string().min(1),
    label: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    url: z.string().optional(),
    summary: z.string().optional(),
    location: z
      .object({
        city: z.string().optional(),
        countryCode: z.string().optional(),
      })
      .optional(),
    profiles: z
      .array(
        z.object({
          network: z.string(),
          username: z.string().optional(),
          url: z.string().url(),
        }),
      )
      .optional(),
  }),
  work: z
    .array(
      z.object({
        name: z.string(),
        position: z.string(),
        location: z.string().optional(),
        startDate: z.string(),
        endDate: z.string().optional(),
        summary: z.string().optional(),
        highlights: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  education: z
    .array(
      z.object({
        institution: z.string(),
        area: z.string().optional(),
        studyType: z.string(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        score: z.string().optional(),
        courses: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  projects: z
    .array(
      z.object({
        name: z.string(),
        description: z.string().optional(),
        highlights: z.array(z.string()).optional(),
        keywords: z.array(z.string()).optional(),
        url: z.string().optional(),
        roles: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  skills: z
    .array(
      z.object({
        name: z.string(),
        level: z.string().optional(),
        keywords: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  awards: z
    .array(
      z.object({
        title: z.string(),
        date: z.string().optional(),
        awarder: z.string().optional(),
        summary: z.string().optional(),
      }),
    )
    .optional(),
  volunteer: z
    .array(
      z.object({
        organization: z.string(),
        position: z.string().optional(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        summary: z.string().optional(),
      }),
    )
    .optional(),
  certificates: z
    .array(
      z.object({
        name: z.string(),
        issuer: z.string().optional(),
        date: z.string().optional(),
      }),
    )
    .optional(),
  x_signalfolio: z
    .object({
      activities: z.array(ActivityItemSchema).optional(),
      evidence: z.array(EvidenceItemSchema).optional(),
    })
    .optional(),
});

export type JsonResume = z.infer<typeof JsonResumeSchema>;

export function toJsonResume(profile: CareerProfileDoc): JsonResume {
  return JsonResumeSchema.parse({
    $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
    basics: {
      name: profile.basics.name,
      label: profile.basics.headline || undefined,
      email: profile.basics.email || undefined,
      phone: profile.basics.phone || undefined,
      url: profile.basics.website || undefined,
      summary: profile.basics.summary || undefined,
      location: profile.basics.location ? { city: profile.basics.location } : undefined,
      profiles: profile.basics.links.map((link) => ({
        network: link.label,
        url: link.url,
      })),
    },
    work: profile.experience.map((exp) => ({
      name: exp.company,
      position: exp.role,
      location: exp.location,
      startDate: exp.startDate,
      endDate: exp.current ? undefined : exp.endDate,
      summary: exp.summary,
      highlights: exp.highlights.map((h) => h.text),
    })),
    education: profile.education.map((edu) => ({
      institution: edu.institution,
      studyType: edu.degree,
      area: edu.field,
      startDate: edu.startDate,
      endDate: edu.endDate,
      score: edu.gpa,
      courses: edu.highlights.map((h) => h.text),
    })),
    projects: profile.projects.map((proj) => ({
      name: proj.name,
      description: proj.description || proj.tagline || undefined,
      highlights: [
        ...(proj.outcome ? [proj.outcome] : []),
        ...proj.highlights.map((h) => h.text),
      ],
      keywords: proj.techStack,
      url: proj.url || proj.repoUrl || undefined,
      roles: proj.role ? [proj.role] : undefined,
    })),
    skills: profile.skills.map((skill) => ({
      name: skill.name,
      level: skill.level,
      keywords: skill.category ? [skill.category] : undefined,
    })),
    awards: profile.awards.map((award) => ({
      title: award.title,
      date: award.date,
      awarder: award.issuer || undefined,
      summary: award.summary,
    })),
    volunteer: profile.activities
      .filter((a) => a.type === 'volunteering' || a.type === 'club_leadership' || a.type === 'mentoring')
      .map((a) => ({
        organization: a.organization || a.title,
        position: a.role || a.title,
        startDate: a.startDate,
        endDate: a.endDate,
        summary: a.description || a.impact || undefined,
      })),
    certificates: profile.activities
      .filter((a) => a.type === 'certification' || a.type === 'workshop')
      .map((a) => ({
        name: a.title,
        issuer: a.organization || undefined,
        date: a.endDate || a.startDate,
      })),
    x_signalfolio:
      profile.activities.length > 0 || profile.evidence.length > 0
        ? {
            activities: profile.activities,
            evidence: profile.evidence,
          }
        : undefined,
  });
}

export function fromJsonResume(input: unknown): CareerProfileDoc {
  const jr = JsonResumeSchema.parse(input);
  const prov = makeProvenance('imported', { ref: 'json-resume' });

  return CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: jr.basics.name,
      headline: jr.basics.label ?? '',
      summary: jr.basics.summary ?? '',
      email: jr.basics.email ?? '',
      phone: jr.basics.phone,
      location: jr.basics.location?.city,
      website: jr.basics.url ?? '',
      links: (jr.basics.profiles ?? []).map((p, idx) => ({
        id: `link-${idx + 1}`,
        label: p.network,
        url: p.url,
        kind: p.network.toLowerCase().includes('github')
          ? 'github'
          : p.network.toLowerCase().includes('linkedin')
            ? 'linkedin'
            : 'website',
        provenance: prov,
      })),
      provenance: prov,
    },
    experience: (jr.work ?? []).map((w, idx) => ({
      id: `exp-${idx + 1}`,
      company: w.name,
      role: w.position,
      location: w.location,
      startDate: w.startDate,
      endDate: w.endDate,
      current: !w.endDate,
      summary: w.summary,
      highlights: (w.highlights ?? []).map((text, hIdx) => ({
        id: `exp-${idx + 1}-h-${hIdx + 1}`,
        text,
        provenance: prov,
      })),
      provenance: prov,
    })),
    education: (jr.education ?? []).map((e, idx) => ({
      id: `edu-${idx + 1}`,
      institution: e.institution,
      degree: e.studyType,
      field: e.area,
      startDate: e.startDate,
      endDate: e.endDate,
      gpa: e.score,
      highlights: (e.courses ?? []).map((text, cIdx) => ({
        id: `edu-${idx + 1}-h-${cIdx + 1}`,
        text,
        provenance: prov,
      })),
      provenance: prov,
    })),
    projects: (jr.projects ?? []).map((p, idx) => {
      const isRepo = Boolean(p.url && p.url.includes('github.com'));
      return {
        id: `proj-${idx + 1}`,
        name: p.name,
        tagline: p.description?.slice(0, 140) ?? '',
        description: p.description ?? '',
        role: p.roles?.[0],
        outcome: p.highlights?.[0],
        url: isRepo ? '' : (p.url ?? ''),
        repoUrl: isRepo ? (p.url ?? '') : '',
        techStack: p.keywords ?? [],
        highlights: (p.highlights ?? []).slice(1).map((text, hIdx) => ({
          id: `proj-${idx + 1}-h-${hIdx + 1}`,
          text,
          provenance: prov,
        })),
        media: [],
        featured: idx < 3,
        provenance: prov,
      };
    }),
    skills: (jr.skills ?? []).map((s, idx) => ({
      id: `skill-${idx + 1}`,
      name: s.name,
      category: s.keywords?.[0],
      level: s.level === 'core' || s.level === 'familiar' ? s.level : 'proficient',
      evidenceIds: [],
      provenance: prov,
    })),
    awards: (jr.awards ?? []).map((a, idx) => ({
      id: `award-${idx + 1}`,
      title: a.title,
      issuer: a.awarder ?? '',
      date: a.date,
      summary: a.summary,
      provenance: prov,
    })),
    activities: jr.x_signalfolio?.activities
      ? jr.x_signalfolio.activities
      : [
          ...(jr.volunteer ?? []).map((v, idx) => ({
            id: `act-vol-${idx + 1}`,
            type: 'volunteering' as const,
            title: v.position ? `${v.position} — ${v.organization}` : v.organization,
            organization: v.organization,
            role: v.position ?? '',
            startDate: v.startDate,
            endDate: v.endDate,
            description: v.summary ?? '',
            skills: [],
            relatedProjectIds: [],
            evidenceIds: [],
            visibility: 'public' as const,
            order: idx,
            provenance: prov,
          })),
          ...(jr.certificates ?? []).map((c, idx) => ({
            id: `act-cert-${idx + 1}`,
            type: 'certification' as const,
            title: c.name,
            organization: c.issuer ?? '',
            role: '',
            endDate: c.date,
            description: '',
            skills: [],
            relatedProjectIds: [],
            evidenceIds: [],
            visibility: 'public' as const,
            order: (jr.volunteer?.length ?? 0) + idx,
            provenance: prov,
          })),
        ],
    evidence: jr.x_signalfolio?.evidence ?? [],
    journal: [],
  });
}
