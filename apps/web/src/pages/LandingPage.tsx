import { Suspense, lazy, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { SceneData } from '@signalfolio/scenes';
import { ResumeDropZone } from '../components/ResumeDropZone.js';
import { TemplateMiniaturePreview } from '../components/TemplateMiniaturePreview.js';

const LazyPortfolioStage = lazy(() =>
  import('@signalfolio/scenes').then((m) => ({ default: m.PortfolioStage })),
);

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onDemoLogin: () => void;
  demoLoginEnabled?: boolean;
  onQuickFileUpload?: (file: File) => void;
  onQuickTextSubmit?: (text: string) => void;
}

const HERO_SCENE_DATA: SceneData = {
  templateKey: 'constellation',
  palette: 'signal-lime',
  density: 'balanced',
  motionIntensity: 'standard',
  cameraMode: 'guided',
  name: 'Jordan Vance',
  headline: 'Full-Stack Software Engineer',
  projects: [
    {
      id: 'p1',
      name: 'TraceLite',
      tagline: 'Zero-dependency request tracer & HTML flamegraph exporter',
      outcome: '850 GitHub stars · 12 contributors',
      techStack: ['TypeScript', 'PostgreSQL', 'SQLite'],
    },
    {
      id: 'p2',
      name: 'PgSentinel',
      tagline: 'Postgres Row-Level Security verifier for CI',
      outcome: 'Prevented 6 multi-tenant policy regressions',
      techStack: ['PostgreSQL', 'TypeScript', 'Vitest'],
    },
    {
      id: 'p3',
      name: 'EdgeFrame',
      tagline: 'Pre-rendered static island router with strict CSP',
      outcome: '1.1s mobile LCP on 4G throttling',
      techStack: ['React', 'Hono', 'Playwright'],
    },
  ],
  experience: [
    { id: 'e1', role: 'Senior Software Engineer', company: 'Northwind Telemetry', startDate: '2024-02' },
  ],
  skills: [
    { id: 's1', name: 'TypeScript', level: 'core', evidenceIds: ['p1', 'p2', 'p3', 'e1'] },
    { id: 's2', name: 'PostgreSQL', level: 'core', evidenceIds: ['p1', 'p2', 'e1'] },
    { id: 's3', name: 'React', level: 'core', evidenceIds: ['p3', 'e1'] },
    { id: 's4', name: 'Hono', level: 'proficient', evidenceIds: ['p3'] },
    { id: 's5', name: 'Playwright', level: 'proficient', evidenceIds: ['p3'] },
  ],
};

const AUDIENCE_TABS = {
  students: {
    title: 'Built for students & new grads',
    points: [
      'Turns coursework, hackathons, and internships into a spatial Path timeline.',
      'Ask-me-3-questions gap filler draws out concrete project outcomes without inventing facts.',
      'Free single-column ATS resume PDF from the exact same Career Profile.',
    ],
    sample: 'Priya Narayanan · Redbud Robotics Intern · 45% fewer WebGL frame drops',
  },
  developers: {
    title: 'Built for software engineers',
    points: [
      'GitHub repos and tech stack automatically wire into the Constellation skill graph.',
      'README-to-case-study drafts carry exact source spans you inspect before publishing.',
      'Pre-rendered static HTML hits 1.1s mobile LCP with strict Content-Security-Policy.',
    ],
    sample: 'Jordan Vance · Northwind Telemetry · 420ms → 110ms ingestion latency',
  },
  designers: {
    title: 'Built for product & systems designers',
    points: [
      'Curated Gallery rooms frame case studies by impact — no messy 3D tweaking required.',
      'Password-protected share links keep NDA work private per application.',
      'Light paper Recruiter mode exports crisp print-ready PDFs.',
    ],
    sample: 'Mateo Delgado · Quarry Design Tools · 31% → 54% onboarding activation',
  },
  job_seekers: {
    title: 'Built for active job seekers',
    points: [
      'Generate a reordered, job-tailored Recruiter view strictly from existing evidence.',
      'Track views per application link without third-party tracking cookies.',
      'Deterministic health checks catch weak verbs, missing metrics, and broken URLs.',
    ],
    sample: 'Northwind Staff Role link · 14 views · Tailored Recruiter mode default',
  },
} as const;

const FAQS = [
  {
    q: 'How is my resume data used?',
    a: 'Your uploaded PDF or DOCX is extracted locally first, reviewed by you before saving, and raw uploaded files are deleted right after confirmation. No paid AI training runs on your data.',
  },
  {
    q: 'Does the AI invent resume bullets or metrics?',
    a: 'Never. Every AI-assisted sentence links to a source span in your Career Profile or your direct answers. Claims with numbers not found in your evidence are flagged unsupported and block publishing until you confirm or remove them.',
  },
  {
    q: 'Will I be locked into this platform?',
    a: 'No. Full JSON Resume export, single-column ATS PDF, DOCX resume, and a standalone static-site ZIP export are available anytime so you always own your work.',
  },
  {
    q: 'Can recruiters and screen readers read a 3D portfolio?',
    a: 'Yes. Every portfolio ships with a fast, zero-JS 2D Recruiter mode and a semantic HTML DOM mirror behind every 3D scene, plus full keyboard controls and prefers-reduced-motion support.',
  },
];

export function LandingPage({
  onOpenAuth,
  onDemoLogin,
  demoLoginEnabled = true,
  onQuickFileUpload,
  onQuickTextSubmit,
}: LandingPageProps) {
  const [scrolled, setScrolled] = useState(false);
  const [heroMode, setHeroMode] = useState<'3d' | 'recruiter'>('3d');
  const [resumeStep, setResumeStep] = useState<'raw' | 'structured' | 'spatial'>('structured');
  const [audience, setAudience] = useState<keyof typeof AUDIENCE_TABS>('developers');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [hoveredClaim, setHoveredClaim] = useState<'latency' | 'bundle'>('latency');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Sticky Navigation */}
      <header
        className={`sticky top-0 z-40 transition-colors duration-200 ${
          scrolled
            ? 'floating-glass border-x-0 border-t-0'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--signal)]" />
            <span className="font-semibold tracking-tight text-sm">SignalFolio</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs text-[var(--text-muted)]">
            <a href="#templates" className="hover:text-[var(--text)]">
              Templates
            </a>
            <a href="#how-it-works" className="hover:text-[var(--text)]">
              How it works
            </a>
            <a href="#pricing" className="hover:text-[var(--text)]">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[var(--text)]">
              Docs & FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] px-2 py-1.5"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold transition-transform active:scale-[0.98]"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              Build my portfolio
            </button>
          </div>
        </div>
      </header>

      {/* 1. Hero */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-6 order-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--border)] bg-[var(--surface-1)] font-mono-data text-[11px] text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--signal)]" />
              <span>Evidence-bound 3D + Recruiter mode</span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.05]">
              Your career,{' '}
              <span className="font-editorial font-normal text-[var(--signal)]">rendered.</span>
            </h1>

            <p className="text-base text-[var(--text-muted)] leading-relaxed">
              Upload a resume. Connect GitHub. Get a 3D portfolio recruiters can read in 30 seconds,
              and take it with you wherever you go.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-transform active:scale-[0.98]"
                style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
              >
                <span>Upload your resume, free</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="http://demo.localhost:5173"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-1)] text-sm hover:border-[var(--signal)] transition-colors"
              >
                <span>See a live example</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
              <span>No card. Export everything, any time.</span>
              {demoLoginEnabled && (
                <button
                  type="button"
                  onClick={onDemoLogin}
                  className="text-[var(--signal)] hover:underline font-mono-data"
                >
                  Instant Demo Workspace →
                </button>
              )}
            </div>

            {onQuickFileUpload && (
              <div className="pt-1">
                <ResumeDropZone
                  compact
                  submitLabel="Start with pasted resume →"
                  onFileSelected={onQuickFileUpload}
                  onTextSubmitted={onQuickTextSubmit}
                />
              </div>
            )}
          </div>

          {/* Right 7/12: 3D Constellation <-> Recruiter Mode Toggle */}
          <div className="lg:col-span-7 order-2 space-y-3 relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-4 rounded-3xl opacity-35 blur-2xl"
              style={{
                background:
                  'radial-gradient(circle at 60% 35%, rgba(198,242,78,0.16), rgba(124,156,255,0.12) 45%, transparent 72%)',
              }}
            />
            <div className="relative flex items-center justify-between gap-2">
              <span className="font-mono-data text-[11px] text-[var(--text-muted)] truncate">
                LIVE PORTFOLIO DEMO · JORDAN VANCE
              </span>
              <button
                type="button"
                onClick={() => setHeroMode((m) => (m === '3d' ? 'recruiter' : '3d'))}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-1)] text-xs font-mono-data whitespace-nowrap shrink-0 hover:border-[var(--signal)] transition-colors"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: heroMode === '3d' ? 'var(--signal)' : 'var(--cool)',
                  }}
                />
                <span>
                  {heroMode === '3d' ? 'Recruiter view (2D)' : 'Explore in 3D'}
                </span>
              </button>
            </div>

            {heroMode === '3d' ? (
              <Suspense
                fallback={
                  <div className="h-[460px] rounded-2xl border border-[var(--border)] bg-[var(--surface-1)] flex items-center justify-center text-xs font-mono-data text-[var(--text-muted)]">
                    Loading Constellation 3D stage...
                  </div>
                }
              >
                <LazyPortfolioStage data={HERO_SCENE_DATA} height={460} />
              </Suspense>
            ) : (
              <div
                className="h-[460px] overflow-y-auto rounded-2xl border border-[var(--paper-border)] p-6 space-y-4"
                style={{ backgroundColor: 'var(--paper)', color: 'var(--ink)' }}
              >
                <div className="flex items-center justify-between border-b border-[var(--paper-border)] pb-3">
                  <div>
                    <div className="text-xl font-semibold">Jordan Vance</div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      Full-Stack Software Engineer · Seattle, WA
                    </div>
                  </div>
                  <span className="font-mono-data text-[10px] px-2 py-0.5 rounded bg-[#E8E7E1]">
                    RECRUITER MODE · 0 KB JS
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="font-mono-data text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                    Selected Projects
                  </div>
                  {HERO_SCENE_DATA.projects.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-lg border border-[var(--paper-border)] bg-white p-3"
                    >
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-[var(--ink-muted)] mt-0.5">{p.tagline}</div>
                      <div className="mt-1 font-medium">Outcome: {p.outcome}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="relative flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-mono-data text-[var(--text-muted)]">
              <span>Drag to orbit · Click any node to trace evidence</span>
              <span className="text-[var(--cool)]">Zero external 3D assets · 60fps procedural WebGL</span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Trust Strip */}
      <section className="border-y border-[var(--border)] bg-[var(--surface-1)]/60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs font-mono-data text-[var(--text-muted)]">
          <span>SUPPORTED FORMATS &amp; PORTABLE STANDARDS</span>
          <div className="flex flex-wrap items-center gap-6 text-[var(--text)]">
            <span>PDF (Text + LinkedIn Export)</span>
            <span>DOCX</span>
            <span>GitHub Read-Only</span>
            <span>JSON Resume v1.0</span>
          </div>
        </div>
      </section>

      {/* 3. Resume to Portfolio */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="font-mono-data text-xs text-[var(--signal)] uppercase tracking-wider">
              One Source of Truth
            </p>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
              From raw resume to structured Career Profile.
            </h2>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-1 text-xs font-mono-data">
            {(['raw', 'structured', 'spatial'] as const).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => setResumeStep(step)}
                className={`px-3 py-1.5 rounded-md capitalize ${
                  resumeStep === step
                    ? 'bg-[var(--surface-2)] text-[var(--signal)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {step}
              </button>
            ))}
          </div>
        </div>

        <div className="hairline-card rounded-2xl p-6 font-mono-data text-xs">
          {resumeStep === 'raw' && (
            <pre className="whitespace-pre-wrap text-[var(--text-muted)] leading-relaxed">
{`JORDAN VANCE · Full-Stack Software Engineer
- Rebuilt ingestion pipeline in TypeScript and PostgreSQL, reducing p95 latency from 420ms to 110ms.
- TraceLite: Open-source request tracer (850 GitHub stars, 12 contributors).`}
            </pre>
          )}
          {resumeStep === 'structured' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-1.5">
                <div className="text-[var(--signal)]">experience[0].highlights[0]</div>
                <div className="text-[var(--text)]">
                  Rebuilt ingestion pipeline in TypeScript and PostgreSQL, reducing p95 latency from
                  420ms to 110ms.
                </div>
                <div className="text-[var(--cool)]">confidence: 0.98 · span: line 11</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-1.5">
                <div className="text-[var(--signal)]">projects[0] · TraceLite</div>
                <div className="text-[var(--text)]">850 GitHub stars · 12 contributors</div>
                <div className="text-[var(--ok)]">linked skills: TypeScript, SQLite</div>
              </div>
            </div>
          )}
          {resumeStep === 'spatial' && (
            <div className="text-[var(--text)]">
              Constellation maps <span className="text-[var(--signal)]">TypeScript (4 refs)</span>{' '}
              and <span className="text-[var(--cool)]">PostgreSQL (3 refs)</span> directly to the
              obsidian project polyhedra you inspect above, while keeping the semantic HTML mirror intact.
            </div>
          )}
        </div>
      </section>

      {/* 4. Recruiter Mode + 5. Evidence-bound AI */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="hairline-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono-data text-xs text-[var(--cool)] uppercase">
              Recruiter Mode
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono-data text-xs text-[var(--ok)]">
              <Clock className="w-3.5 h-3.5" /> &lt; 30s candidate scan
            </span>
          </div>
          <h3 className="text-xl font-semibold">Immersive for explorers. Paper-fast for hiring.</h3>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Hiring managers opening 40 portfolios get pre-rendered light-paper HTML in under a second.
            Anyone who wants depth clicks <strong className="text-[var(--text)]">Explore in 3D</strong>.
          </p>
        </div>

        <div className="hairline-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono-data text-xs text-[var(--signal)] uppercase">
              Evidence-Bound AI
            </span>
            <span className="font-mono-data text-xs text-[var(--text-muted)]">
              Hover claim to trace source
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-2">
              <div className="text-[var(--text-muted)] font-mono-data text-[10px]">GENERATED COPY</div>
              <button
                type="button"
                onMouseEnter={() => setHoveredClaim('latency')}
                onFocus={() => setHoveredClaim('latency')}
                className={`block w-full text-left p-1.5 rounded ${
                  hoveredClaim === 'latency' ? 'bg-[var(--signal)]/15 text-[var(--signal)]' : ''
                }`}
              >
                Engineered ingestion service cutting p95 latency 420ms → 110ms.
              </button>
              <button
                type="button"
                onMouseEnter={() => setHoveredClaim('bundle')}
                onFocus={() => setHoveredClaim('bundle')}
                className={`block w-full text-left p-1.5 rounded ${
                  hoveredClaim === 'bundle' ? 'bg-[var(--cool)]/15 text-[var(--cool)]' : ''
                }`}
              >
                Migrated customer console, trimming bundle size by 38%.
              </button>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-2 font-mono-data">
              <div className="text-[var(--text-muted)] text-[10px]">GROUNDED SOURCE SPAN</div>
              <p className="text-[11px] leading-relaxed">
                {hoveredClaim === 'latency'
                  ? 'Resume line 11: "reducing p95 latency from 420ms to 110ms across 18M daily events"'
                  : 'Resume line 12: "Led migration to React 19 and Vite, cutting initial JS bundle size by 38%"'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Template Gallery */}
      <section id="templates" className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 space-y-6">
        <div>
          <p className="font-mono-data text-xs text-[var(--signal)] uppercase tracking-wider">
            Curated 3D Scenes
          </p>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight mt-1">
            Three procedural templates, all with Recruiter fallback.
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              key: 'cinematic' as const,
              name: 'Cinematic',
              sub: 'demo-cinematic',
              audience: 'Flagship · All Roles',
              desc: 'Particle portrait hero, silver-gradient display typography, generative work plates, and playable Breakout.',
            },
            {
              key: 'constellation' as const,
              name: 'Constellation',
              sub: 'demo',
              audience: 'Developers',
              desc: 'Skills become glowing stars sized by project & repo evidence; selecting lights up linked work.',
            },
            {
              key: 'path' as const,
              name: 'Path',
              sub: 'priya',
              audience: 'Students & Early Career',
              desc: 'Your career timeline rendered as a continuous navigable route with milestone landmarks.',
            },
            {
              key: 'gallery' as const,
              name: 'Gallery',
              sub: 'mateo',
              audience: 'Designers',
              desc: 'Projects staged inside framed matte-obsidian exhibition rooms sized by impact.',
            },
          ].map((tpl) => (
            <div key={tpl.name} className="hairline-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <TemplateMiniaturePreview templateKey={tpl.key} />
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-medium">{tpl.name}</h3>
                  <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                    {tpl.audience}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{tpl.desc}</p>
              </div>
              <a
                href={`http://${tpl.sub}.localhost:5173`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-mono-data text-[var(--signal)] hover:underline"
              >
                <span>Open {tpl.sub}.localhost example</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* 7. How it works */}
      <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
        <div className="hairline-card rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              step: '01 · Import',
              icon: FileText,
              desc: 'Drop a PDF, DOCX, LinkedIn PDF export, or GitHub handle. Text is extracted locally first.',
            },
            {
              step: '02 · Review',
              icon: Sparkles,
              desc: 'Inspect every extracted field next to its highlighted source line. Nothing saves unreviewed.',
            },
            {
              step: '03 · Publish',
              icon: Layers,
              desc: 'Pick a curated 3D template, pass deterministic quality checks, and publish static HTML.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="space-y-2">
                <div className="inline-flex items-center gap-2 font-mono-data text-xs text-[var(--signal)]">
                  <Icon className="w-4 h-4" />
                  <span>{item.step}</span>
                </div>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. For You */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-semibold tracking-tight">Built for how you get hired.</h2>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['students', 'Students'],
                ['developers', 'Developers'],
                ['designers', 'Designers'],
                ['job_seekers', 'Job seekers'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAudience(key)}
                className={`px-3 py-1.5 rounded-lg text-xs border ${
                  audience === key
                    ? 'border-[var(--signal)] bg-[var(--surface-2)] text-[var(--signal)]'
                    : 'border-[var(--border)] text-[var(--text-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="hairline-card rounded-2xl p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7 space-y-3">
            <h3 className="text-lg font-medium">{AUDIENCE_TABS[audience].title}</h3>
            <ul className="space-y-2 text-sm text-[var(--text-muted)]">
              {AUDIENCE_TABS[audience].points.map((pt) => (
                <li key={pt} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="md:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 font-mono-data text-xs space-y-2">
            <div className="text-[10px] text-[var(--text-muted)] uppercase">Sample Profile Signal</div>
            <div className="text-[var(--signal)]">{AUDIENCE_TABS[audience].sample}</div>
          </div>
        </div>
      </section>

      {/* 9. Own your work */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
        <div className="hairline-card rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 font-mono-data text-xs text-[var(--ok)]">
              <ShieldCheck className="w-4 h-4" />
              <span>LEAVE-ANY-TIME PROMISE</span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">
              Platforms shut down. Your portfolio shouldn&apos;t.
            </h2>
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
              Export your Career Profile as standard JSON Resume, single-column ATS PDF, DOCX, or a
              standalone static-site ZIP — free on every plan, forever.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono-data text-xs text-[var(--text)]">
            <Download className="w-4 h-4 text-[var(--signal)]" />
            <span>JSON · PDF · DOCX · Static ZIP</span>
          </div>
        </div>
      </section>

      {/* 10. Pricing */}
      <section id="pricing" className="max-w-6xl mx-auto px-4 sm:px-6 pb-16 space-y-6">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Simple, portable pricing.</h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Transparent plans for every stage of your career — export everything freely on any tier.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              name: 'Free',
              price: '$0',
              features: [
                '1 published portfolio on subdomain',
                'Constellation & Path templates',
                'Resume import + Recruiter mode',
                'Full JSON, PDF, DOCX, ZIP export',
              ],
            },
            {
              name: 'Pro',
              price: '$10/mo',
              highlight: true,
              features: [
                'Unlimited portfolios & Gallery template',
                'Job-tailored views + per-link analytics',
                'Password-protected share links',
                'Custom domain DNS setup',
              ],
            },
            {
              name: 'Student',
              price: '$0',
              features: [
                'Pro features via student profile',
                'Coursework & hackathon gap filler',
                'ATS single-column resume export',
                'Full data ownership',
              ],
            },
          ].map((tier) => (
            <div
              key={tier.name}
              className={`hairline-card rounded-2xl p-6 space-y-4 ${
                tier.highlight ? 'border-[var(--signal)]/50' : ''
              }`}
            >
              <div className="flex items-baseline justify-between">
                <h3 className="text-base font-medium">{tier.name}</h3>
                <span className="font-mono-data text-xl text-[var(--signal)]">{tier.price}</span>
              </div>
              <ul className="space-y-2 text-xs text-[var(--text-muted)]">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="w-full py-2 rounded-lg border border-[var(--border-strong)] text-xs font-medium hover:border-[var(--signal)]"
              >
                Get started
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 11. FAQ */}
      <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 pb-16 space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Frequently asked questions</h2>
        <div className="space-y-2">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="hairline-card rounded-xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between text-left text-sm font-medium"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--text-muted)] transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-xs text-[var(--text-muted)] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 12. Final CTA & Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface-1)]/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-8 border-b border-[var(--border)]">
            <div>
              <h2 className="text-2xl font-semibold">
                Ready in five minutes. <span className="font-editorial font-normal text-[var(--signal)]">Yours forever.</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-5 py-2.5 rounded-lg text-sm font-semibold shrink-0"
              style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
            >
              Upload your resume, free
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
            <div className="flex flex-wrap gap-5">
              <a href="#templates" className="hover:text-[var(--text)]">Templates</a>
              <a href="#pricing" className="hover:text-[var(--text)]">Pricing</a>
              <a href="#faq" className="hover:text-[var(--text)]">Export format</a>
              <a href="#faq" className="hover:text-[var(--text)]">Privacy</a>
            </div>
            <span className="font-mono-data text-[11px]">
              Made with the same engine you&apos;ll publish with.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
