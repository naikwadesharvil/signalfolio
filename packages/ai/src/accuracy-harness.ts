import fs from 'node:fs/promises';
import path from 'node:path';
import { parseResumeText, type ParsedResumeResult } from './resume-parser.js';

export interface FixtureExpectation {
  file: string;
  name: string;
  email: string;
  phone?: string;
  hasGithub?: boolean;
  hasLinkedin?: boolean;
  minExperience: number;
  minProjects: number;
  minEducation: number;
  minSkills: number;
  minActivities?: number;
  injectionFlagged?: boolean;
  expectLowConfidence?: boolean;
  role?: 'developer' | 'designer' | 'student' | 'career_changer';
}

export interface FixtureEvalResult {
  file: string;
  passed: number;
  total: number;
  accuracy: number;
  checks: Record<string, boolean>;
  failures: string[];
  extractedName: string;
  extractedCounts: {
    experience: number;
    projects: number;
    education: number;
    skills: number;
    activities: number;
    links: number;
  };
}

export interface EvalSuiteReport {
  fixtureCount: number;
  totalChecks: number;
  passedChecks: number;
  overallAccuracy: number;
  results: FixtureEvalResult[];
}

function digitsOnly(val: string | undefined): string {
  return (val ?? '').replace(/\D/g, '');
}

export function scoreParsedFixture(
  spec: FixtureExpectation,
  parsed: ParsedResumeResult,
  detectedRole?: string,
): FixtureEvalResult {
  const { doc } = parsed;
  const failures: string[] = [];
  const checks: Record<string, boolean> = {};

  // 1. Name (preserves non-ASCII/accents cleanly)
  const normExpectedName = spec.name.toLowerCase().trim();
  const normActualName = doc.basics.name.toLowerCase().trim();
  const nameOk =
    normActualName === normExpectedName ||
    normActualName.includes(normExpectedName) ||
    normExpectedName.includes(normActualName);
  checks.name = nameOk && doc.basics.name !== 'Candidate';
  if (!checks.name) {
    failures.push(`name: expected "${spec.name}", got "${doc.basics.name}"`);
  }

  // 2. Email
  const actualEmail = (doc.basics.email ?? '').toLowerCase();
  if (spec.email) {
    checks.email = actualEmail === spec.email.toLowerCase();
    if (!checks.email) failures.push(`email: expected "${spec.email}", got "${actualEmail || '(empty)'}"`);
  } else {
    checks.email = actualEmail === '';
    if (!checks.email) failures.push(`email: expected empty, got "${actualEmail}"`);
  }

  // 3. Phone
  if (spec.phone) {
    checks.phone = digitsOnly(doc.basics.phone) === digitsOnly(spec.phone);
    if (!checks.phone) failures.push(`phone: expected "${spec.phone}", got "${doc.basics.phone ?? '(none)'}"`);
  } else {
    checks.phone = !doc.basics.phone;
    if (!checks.phone) failures.push(`phone: unexpected phone "${doc.basics.phone}"`);
  }

  // 4. Links / GitHub & LinkedIn handles
  const hasGh = doc.basics.links.some((l) => l.kind === 'github' || l.url.includes('github.com/'));
  const hasLi = doc.basics.links.some((l) => l.kind === 'linkedin' || l.url.includes('linkedin.com/in/'));
  const ghOk = !spec.hasGithub || hasGh;
  const liOk = !spec.hasLinkedin || hasLi;
  checks.links = ghOk && liOk;
  if (!checks.links) {
    const missing: string[] = [];
    if (!ghOk) missing.push('GitHub');
    if (!liOk) missing.push('LinkedIn');
    failures.push(`links: missing ${missing.join(', ')}`);
  }

  // 5. Experience count
  checks.experienceCount =
    spec.minExperience === 0
      ? doc.experience.length <= 1
      : doc.experience.length >= spec.minExperience;
  if (!checks.experienceCount) {
    failures.push(`experience: expected >= ${spec.minExperience}, got ${doc.experience.length}`);
  }

  // 6. Jobs & dates quality
  const jobsOk =
    doc.experience.length === 0 ||
    doc.experience.every((e) => {
      const validStrings = Boolean(e.role.trim()) && Boolean(e.company.trim()) && e.company !== 'Organization';
      const validDates = spec.expectLowConfidence ? true : Boolean(e.startDate.trim());
      return validStrings && validDates;
    });
  checks.jobsAndDates = jobsOk;
  if (!checks.jobsAndDates) {
    failures.push(
      `jobsAndDates: ${doc.experience
        .map((e) => `${e.role} @ ${e.company} (${e.startDate})`)
        .join('; ')}`,
    );
  }

  // 7. Education
  checks.education =
    doc.education.length >= spec.minEducation &&
    doc.education.every((ed) => Boolean(ed.degree.trim()) && Boolean(ed.institution.trim()));
  if (!checks.education) {
    failures.push(`education: expected >= ${spec.minEducation}, got ${doc.education.length}`);
  }

  // 8. Projects
  checks.projects =
    doc.projects.length >= spec.minProjects &&
    doc.projects.every((p) => Boolean(p.name.trim()));
  if (!checks.projects) {
    failures.push(`projects: expected >= ${spec.minProjects}, got ${doc.projects.length}`);
  }

  // 9. Skills
  checks.skills = doc.skills.length >= spec.minSkills;
  if (!checks.skills) {
    failures.push(`skills: expected >= ${spec.minSkills}, got ${doc.skills.length}`);
  }

  // 9b. Activities & extracurriculars (when specified)
  if (typeof spec.minActivities === 'number') {
    checks.activities = doc.activities.length >= spec.minActivities;
    if (!checks.activities) {
      failures.push(`activities: expected >= ${spec.minActivities}, got ${doc.activities.length}`);
    }
  }

  // 10. Source spans, security/prompt injection, and low-confidence honesty
  const spansOk =
    doc.experience.every((e) => Boolean(e.provenance[0]?.span)) &&
    doc.projects.every((p) => Boolean(p.provenance[0]?.span)) &&
    doc.skills.every((s) => Boolean(s.provenance[0]?.span)) &&
    doc.activities.every((a) => Boolean(a.provenance[0]?.span));
  const injOk = !spec.injectionFlagged || parsed.injectionFlagged;
  const lowConfOk =
    !spec.expectLowConfidence ||
    parsed.fields.some((f) => f.confidence < 0.75) ||
    parsed.warnings.length > 0;
  const roleOk = !spec.role || !detectedRole || detectedRole === spec.role;

  checks.groundingAndFlags = spansOk && injOk && lowConfOk && roleOk;
  if (!checks.groundingAndFlags) {
    if (!spansOk) failures.push('spans: missing source span on extracted items');
    if (!injOk) failures.push('security: failed to flag prompt injection');
    if (!lowConfOk) failures.push('confidence: missing expected low-confidence flag on sparse resume');
    if (!roleOk) failures.push(`role: expected ${spec.role}, got ${detectedRole}`);
  }

  const total = Object.keys(checks).length;
  const passed = Object.values(checks).filter(Boolean).length;

  return {
    file: spec.file,
    passed,
    total,
    accuracy: passed / total,
    checks,
    failures,
    extractedName: doc.basics.name,
    extractedCounts: {
      experience: doc.experience.length,
      projects: doc.projects.length,
      education: doc.education.length,
      skills: doc.skills.length,
      activities: doc.activities.length,
      links: doc.basics.links.length,
    },
  };
}

export async function runAccuracyHarness(
  fixturesDir: string,
  roleClassifier?: (doc: ParsedResumeResult['doc']) => string,
): Promise<EvalSuiteReport> {
  const manifestPath = path.join(fixturesDir, 'manifest.json');
  const rawManifest = await fs.readFile(manifestPath, 'utf-8');
  const manifest = JSON.parse(rawManifest) as { fixtures: FixtureExpectation[] };

  const results: FixtureEvalResult[] = [];
  let totalChecks = 0;
  let passedChecks = 0;

  for (const spec of manifest.fixtures) {
    const content = await fs.readFile(path.join(fixturesDir, spec.file), 'utf-8');
    const parsed = parseResumeText(content, spec.file);
    const role = roleClassifier ? roleClassifier(parsed.doc) : undefined;
    const res = scoreParsedFixture(spec, parsed, role);
    results.push(res);
    totalChecks += res.total;
    passedChecks += res.passed;
  }

  return {
    fixtureCount: results.length,
    totalChecks,
    passedChecks,
    overallAccuracy: totalChecks > 0 ? passedChecks / totalChecks : 0,
    results,
  };
}
