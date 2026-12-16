import fs from 'node:fs/promises';
import path from 'node:path';
import { createDefaultPortfolioDoc } from '../packages/schema/src/index.ts';
import {
  OllamaAiProvider,
  critiquePortfolio,
  draftFromGapAnswers,
  draftRepoCaseStudy,
  improveBullet,
  parseResumeWithAi,
  tailorProfileForJob,
} from '../packages/ai/src/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const fixturesDir = path.join(root, 'fixtures/resumes');
const provider = new OllamaAiProvider('http://127.0.0.1:11434', 'llama3.2', 25000);

async function main() {
  const reachable = await provider.isAvailable();
  if (!reachable) {
    console.error('Ollama llama3.2 is NOT reachable at http://127.0.0.1:11434');
    process.exit(1);
  }

  const files = (await fs.readdir(fixturesDir)).filter((f) => f.endsWith('.txt')).sort();
  const parsedProfiles = [];

  // 1. Resume Parsing across all 10 fixtures
  const parseStats = [];
  for (const file of files) {
    const rawText = await fs.readFile(path.join(fixturesDir, file), 'utf8');
    const started = Date.now();
    const res = await parseResumeWithAi(rawText, file, provider);
    const ms = Date.now() - started;
    parsedProfiles.push({ file, doc: res.doc });
    const hasCore =
      Boolean(res.doc.basics.name) &&
      (res.doc.experience.length > 0 || res.doc.projects.length > 0) &&
      res.doc.skills.length > 0;
    parseStats.push({
      file,
      pass: hasCore && !res.aiUsage?.fallbackUsed,
      fallbackUsed: Boolean(res.aiUsage?.fallbackUsed),
      ms,
      provider: res.aiUsage?.provider ?? 'mock',
    });
  }

  // 2. Bullet Improvement across 10 bullets (1 from each fixture where available)
  const bulletStats = [];
  for (const { file, doc } of parsedProfiles) {
    const sampleBullet =
      doc.experience[0]?.highlights[0]?.text ??
      doc.projects[0]?.highlights[0]?.text ??
      `worked on ${doc.projects[0]?.name ?? 'service'} improving reliability by 25%`;
    const context = `${doc.experience[0]?.role ?? ''} ${doc.experience[0]?.company ?? ''} ${doc.basics.headline}`;
    const started = Date.now();
    const res = await improveBullet(sampleBullet, context, provider);
    const ms = Date.now() - started;
    bulletStats.push({
      file,
      pass: res.after.length > 5 && res.status === 'supported' && !res.usage.fallbackUsed,
      status: res.status,
      fallbackUsed: Boolean(res.usage.fallbackUsed),
      ms,
      before: sampleBullet.slice(0, 60),
      after: res.after.slice(0, 80),
    });
  }

  // 3. Ask-Me-Three-Questions across 5 fixture profiles
  const qaStats = [];
  for (const { file, doc } of parsedProfiles.slice(0, 5)) {
    const proj = doc.projects[0];
    const name = proj?.name ?? 'SignalProject';
    const goal = proj?.tagline || 'Improve developer observability across local builds.';
    const role = `Built ${name} using ${proj?.techStack.slice(0, 3).join(', ') || 'TypeScript'}.`;
    const outcome = proj?.outcome || 'Reduced onboarding time by 35%.';
    const started = Date.now();
    const res = await draftFromGapAnswers(name, { goal, role, outcome }, provider);
    const ms = Date.now() - started;
    qaStats.push({
      file,
      pass: res.tagline.length > 3 && res.status === 'supported' && !res.usage.fallbackUsed,
      status: res.status,
      fallbackUsed: Boolean(res.usage.fallbackUsed),
      ms,
    });
  }

  // 4. Repo-to-Case-Study across 5 fixtures
  const caseStats = [];
  for (const { file, doc } of parsedProfiles.slice(0, 5)) {
    const proj = doc.projects[0];
    const started = Date.now();
    const res = await draftRepoCaseStudy(
      {
        name: proj?.name ?? 'CoreTool',
        description: proj?.description || proj?.tagline || 'Open-source developer tool.',
        techStack: proj?.techStack ?? ['TypeScript'],
        highlights: [proj?.outcome || 'Reduced CI latency by 30%.'],
        repoUrl: proj?.repoUrl || undefined,
      },
      provider,
    );
    const ms = Date.now() - started;
    caseStats.push({
      file,
      pass:
        res.summary.length > 10 &&
        res.highlights.every((h) => h.status === 'supported') &&
        !res.usage.fallbackUsed,
      fallbackUsed: Boolean(res.usage.fallbackUsed),
      ms,
    });
  }

  // 5. Job-Tailored Views across 5 fixtures
  const tailorStats = [];
  const jdSamples = [
    { title: 'Senior Full-Stack Engineer', company: 'Northstar', jd: 'Seeking TypeScript, PostgreSQL, React, latency optimization, and automated CI testing.' },
    { title: 'Frontend UI Engineer', company: 'Prism', jd: 'Design systems, React accessibility, Figma tokens, responsive layout, TypeScript.' },
    { title: 'Distributed Systems SRE', company: 'Harbor', jd: 'Go, Rust, Kubernetes telemetry, OpenTelemetry tracing, reliability engineering.' },
    { title: 'ML Infrastructure Engineer', company: 'VectorLab', jd: 'Python, PyTorch inference optimization, GPU profiling, data pipelines.' },
    { title: 'Security Engineer', company: 'Aegis', jd: 'PostgreSQL RLS, auth security, static analysis, threat modeling, TypeScript.' },
  ];
  for (let i = 0; i < 5; i += 1) {
    const { file, doc } = parsedProfiles[i];
    const jd = jdSamples[i];
    const validIds = new Set(doc.projects.map((p) => p.id));
    const started = Date.now();
    const res = await tailorProfileForJob(doc, jd.title, jd.company, jd.jd, provider);
    const ms = Date.now() - started;
    const allIdsValid = res.projectIds.every((id) => validIds.has(id));
    tailorStats.push({
      file,
      pass: allIdsValid && res.projectIds.length === doc.projects.length && !res.usage.fallbackUsed,
      fallbackUsed: Boolean(res.usage.fallbackUsed),
      ms,
    });
  }

  // 6. Portfolio Critic across 5 fixtures
  const criticStats = [];
  for (const { file, doc } of parsedProfiles.slice(0, 5)) {
    const port = createDefaultPortfolioDoc(`${doc.basics.name} Portfolio`, 'constellation');
    const started = Date.now();
    const res = await critiquePortfolio(doc, port, provider);
    const ms = Date.now() - started;
    criticStats.push({
      file,
      pass:
        res.aiSummary.length > 15 &&
        res.items.some((i) => i.kind === 'ai-opinion') &&
        !res.usage.fallbackUsed,
      fallbackUsed: Boolean(res.usage.fallbackUsed),
      score: res.score,
      ms,
    });
  }

  const summarize = (arr) => ({
    total: arr.length,
    passed: arr.filter((x) => x.pass).length,
    fallbacks: arr.filter((x) => x.fallbackUsed).length,
    avgMs: Math.round(arr.reduce((s, x) => s + x.ms, 0) / Math.max(1, arr.length)),
    minMs: Math.min(...arr.map((x) => x.ms)),
    maxMs: Math.max(...arr.map((x) => x.ms)),
  });

  console.log(
    JSON.stringify(
      {
        model: provider.model,
        summary: {
          resumeParsing: summarize(parseStats),
          bulletImprovement: summarize(bulletStats),
          askThreeQuestions: summarize(qaStats),
          repoCaseStudy: summarize(caseStats),
          jobTailoredViews: summarize(tailorStats),
          portfolioCritic: summarize(criticStats),
        },
        details: {
          parseStats,
          bulletStats,
          qaStats,
          caseStats,
          tailorStats,
          criticStats,
        },
      },
      null,
      2,
    ),
  );
}

await main();
