import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  SCHEMA_VERSION,
  createDefaultPortfolioDoc,
  makeProvenance,
  type CareerProfileDoc,
  type PortraitData,
  type TemplateKey,
} from '@signalfolio/schema';
import { createDatabase, type DatabaseContext } from './client.js';
import {
  analyticsDaily,
  careerProfileRevisions,
  careerProfiles,
  portfolioReports,
  portfolioSnapshots,
  portfolios,
  profiles,
  systemMeta,
  templates,
  users,
} from './schema.js';
import { hashPassword } from '../auth/crypto.js';
import { ensureAdminAccount } from '../admin/create-admin.js';
import { DEFAULT_FEATURE_SWITCHES, DEFAULT_QUOTA_OVERRIDES } from '../lib/system-settings.js';
import { ensureRichWorldPersonasSeeded } from './seed-personas.js';

function buildSyntheticMonochromePortrait(personName: string): PortraitData {
  const bytes: number[] = [];
  const dots: string[] = [];
  for (let gy = 14; gy <= 284; gy += 6) {
    for (let gx = 20; gx <= 220; gx += 6) {
      const nx = (gx - 120) / 100;
      const headDx = (gx - 120) / 42;
      const headDy = (gy - 96) / 52;
      const inHead = headDx * headDx + headDy * headDy <= 1.0;

      const neckDx = (gx - 120) / 18;
      const inNeck = gy >= 136 && gy <= 178 && neckDx * neckDx <= 1.0;

      const shoulderDx = (gx - 120) / 86;
      const shoulderDy = (gy - 255) / 84;
      const inShoulders = gy >= 170 && shoulderDx * shoulderDx + shoulderDy * shoulderDy <= 1.0;

      if (inHead || inNeck || inShoulders) {
        // Dramatic top-left key lighting & halftone rim dropoff
        const light = Math.max(
          0.16,
          Math.min(
            1,
            0.85 - (gy / 300) * 0.42 - nx * 0.28 + Math.sin(gx * 0.12 + gy * 0.12) * 0.08,
          ),
        );
        const lumByte = Math.round(light * 255);
        bytes.push(Math.round((gx / 239) * 255), Math.round((gy / 299) * 255), lumByte);
        if (lumByte > 72) {
          const r = (0.7 + light * 1.9).toFixed(2);
          dots.push(
            `<circle cx="${gx}" cy="${gy}" r="${r}" fill="#F4F4F5" fill-opacity="${(0.25 + light * 0.7).toFixed(2)}"/>`,
          );
        }
      }
    }
  }
  const pointsB64 = Buffer.from(bytes).toString('base64');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 300" width="240" height="300"><rect width="240" height="300" fill="#050506"/>${dots.join('')}</svg>`;
  const halftoneWebp = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return {
    pointsB64,
    pointCount: Math.floor(bytes.length / 3),
    width: 240,
    height: 300,
    focusX: 0.5,
    focusY: 0.34,
    halftoneWebp,
    alt: `${personName} synthetic halftone silhouette portrait`,
    updatedAt: '2026-12-17T00:00:00.000Z',
  };
}

function buildJordanProfile(): CareerProfileDoc {
  const imp = makeProvenance('imported', { ref: 'jordan-resume.pdf', confidence: 0.96 });
  const gh = makeProvenance('github', { ref: 'github.com/jordan-vance-synth', confidence: 1 });
  return CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Jordan Vance',
      headline: 'Full-Stack Software Engineer · Distributed Systems & Developer Tools',
      summary:
        'Full-stack engineer with 5 years of experience building TypeScript web applications, low-latency ingestion pipelines, and PostgreSQL-backed developer tools.',
      email: 'jordan.vance@example.invalid',
      location: 'Seattle, WA',
      website: 'https://jordan-vance.example.invalid',
      portrait: buildSyntheticMonochromePortrait('Jordan Vance'),
      links: [
        {
          id: 'link-gh',
          label: 'GitHub',
          url: 'https://github.com/jordan-vance-synth',
          kind: 'github',
          provenance: gh,
        },
        {
          id: 'link-web',
          label: 'Website',
          url: 'https://jordan-vance.example.invalid',
          kind: 'website',
          provenance: imp,
        },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'exp-northwind',
        company: 'Northwind Telemetry',
        role: 'Senior Software Engineer',
        location: 'Seattle, WA',
        startDate: '2024-02',
        current: true,
        summary: 'Lead engineer on real-time telemetry ingestion and React 19 customer console.',
        highlights: [
          {
            id: 'h-nw-1',
            text: 'Rebuilt ingestion pipeline in TypeScript and PostgreSQL, reducing p95 latency from 420ms to 110ms across 18M daily events.',
            provenance: makeProvenance('imported', {
              ref: 'jordan-resume.pdf',
              span: 'Rebuilt ingestion pipeline in TypeScript and PostgreSQL, reducing p95 latency from 420ms to 110ms',
              confidence: 0.98,
            }),
          },
          {
            id: 'h-nw-2',
            text: 'Led migration of customer dashboard to React 19 and Vite, cutting initial JS bundle size by 38%.',
            provenance: imp,
          },
          {
            id: 'h-nw-3',
            text: 'Mentored 3 junior engineers and authored internal Zod API schema contract guidelines.',
            provenance: imp,
          },
        ],
        provenance: imp,
      },
      {
        id: 'exp-harbor',
        company: 'Harbor Cloud Systems',
        role: 'Software Engineer',
        location: 'Seattle, WA',
        startDate: '2021-06',
        endDate: '2024-01',
        current: false,
        highlights: [
          {
            id: 'h-hb-1',
            text: 'Built role-based access control and audit logging for 1,200+ enterprise workspaces using Node.js and PostgreSQL.',
            provenance: imp,
          },
          {
            id: 'h-hb-2',
            text: 'Designed automated schema validation tests that caught 14 breaking contract changes prior to release.',
            provenance: imp,
          },
        ],
        provenance: imp,
      },
    ],
    education: [
      {
        id: 'edu-cascade',
        institution: 'Cascade State University',
        degree: 'B.S.',
        field: 'Computer Science',
        startDate: '2017-09',
        endDate: '2021-05',
        gpa: '3.82',
        highlights: [],
        provenance: imp,
      },
    ],
    projects: [
      {
        id: 'proj-tracelite',
        name: 'TraceLite',
        tagline: 'Zero-dependency request tracer & HTML flamegraph exporter',
        description:
          'Open-source lightweight distributed request tracer written in TypeScript and SQLite, exporting standalone flamegraphs.',
        role: 'Creator & Maintainer',
        outcome: '850 GitHub stars, 12 contributors, used in 40+ CI pipelines.',
        repoUrl: 'https://github.com/jordan-vance-synth/tracelite',
        url: 'https://tracelite.example.invalid',
        techStack: ['TypeScript', 'PostgreSQL', 'SQLite', 'Vite'],
        highlights: [
          {
            id: 'h-tl-1',
            text: 'Implemented zero-dependency flamegraph export to standalone HTML under 18 KB.',
            provenance: gh,
          },
        ],
        media: [],
        featured: true,
        provenance: gh,
      },
      {
        id: 'proj-pgsentinel',
        name: 'PgSentinel',
        tagline: 'Row-Level Security policy verifier for CI',
        description:
          'Static and runtime test harness that simulates cross-tenant access across Postgres migrations.',
        role: 'Lead Author',
        outcome: 'Prevented 6 multi-tenant policy regressions across staging environments.',
        repoUrl: 'https://github.com/jordan-vance-synth/pgsentinel',
        techStack: ['PostgreSQL', 'Drizzle ORM', 'TypeScript', 'Vitest'],
        highlights: [],
        media: [],
        featured: true,
        provenance: gh,
      },
      {
        id: 'proj-edgeframe',
        name: 'EdgeFrame',
        tagline: 'Pre-rendered static island router with strict CSP headers',
        description:
          'Minimal edge-ready static HTML compiler with progressive hydration and Lighthouse 98+ defaults.',
        role: 'Author',
        outcome: '1.1s mobile LCP on 4G throttling benchmarks.',
        repoUrl: 'https://github.com/jordan-vance-synth/edgeframe',
        techStack: ['Hono', 'TypeScript', 'React', 'Playwright'],
        highlights: [],
        media: [],
        featured: true,
        provenance: gh,
      },
    ],
    skills: [
      {
        id: 'sk-ts',
        name: 'TypeScript',
        category: 'Languages',
        level: 'core',
        evidenceIds: ['exp-northwind', 'proj-tracelite', 'proj-pgsentinel', 'proj-edgeframe'],
        provenance: imp,
      },
      {
        id: 'sk-pg',
        name: 'PostgreSQL',
        category: 'Data',
        level: 'core',
        evidenceIds: ['exp-northwind', 'exp-harbor', 'proj-pgsentinel'],
        provenance: imp,
      },
      {
        id: 'sk-react',
        name: 'React',
        category: 'Frontend',
        level: 'core',
        evidenceIds: ['exp-northwind', 'proj-edgeframe'],
        provenance: imp,
      },
      {
        id: 'sk-hono',
        name: 'Hono',
        category: 'Backend',
        level: 'proficient',
        evidenceIds: ['proj-edgeframe'],
        provenance: gh,
      },
      {
        id: 'sk-drizzle',
        name: 'Drizzle ORM',
        category: 'Data',
        level: 'proficient',
        evidenceIds: ['proj-pgsentinel'],
        provenance: gh,
      },
      {
        id: 'sk-pw',
        name: 'Playwright',
        category: 'Quality',
        level: 'proficient',
        evidenceIds: ['proj-edgeframe'],
        provenance: imp,
      },
    ],
    awards: [
      {
        id: 'aw-1',
        title: 'Northwind Engineering Impact Award',
        issuer: 'Northwind Telemetry',
        date: '2025-11',
        summary: 'Recognized for 4x ingestion latency improvement.',
        provenance: imp,
      },
    ],
    journal: [
      {
        id: 'j-1',
        date: '2026-11-15',
        prompt: 'What did you ship or learn this month?',
        entry: 'Shipped PGlite-backed schema contract tests that cut CI cold start by 40%.',
        promotedToProfile: true,
      },
    ],
  });
}

function buildPriyaProfile(): CareerProfileDoc {
  const imp = makeProvenance('imported', { ref: 'priya-resume.pdf', confidence: 0.94 });
  return CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Priya Narayanan',
      headline: 'Computer Engineering Student · Robotics & Interactive 3D Graphics',
      summary:
        'Senior Computer Engineering undergraduate building real-time WebGL telemetry tools and accessible campus software.',
      email: 'priya.narayanan@example.invalid',
      location: 'Austin, TX',
      links: [
        {
          id: 'p-gh',
          label: 'GitHub',
          url: 'https://github.com/priya-n-synth',
          kind: 'github',
          provenance: imp,
        },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'p-exp-1',
        company: 'Redbud Robotics',
        role: 'Software Engineering Intern',
        location: 'Austin, TX',
        startDate: '2026-05',
        endDate: '2026-08',
        current: false,
        highlights: [
          {
            id: 'p-h-1',
            text: 'Built browser-based 60Hz robot telemetry replay viewer in React Three Fiber, cutting frame drops by 45% using instanced meshes.',
            provenance: imp,
          },
        ],
        provenance: imp,
      },
    ],
    education: [
      {
        id: 'p-edu-1',
        institution: 'Lone Star Institute of Technology',
        degree: 'B.S.',
        field: 'Computer Engineering',
        startDate: '2023-09',
        endDate: '2027-05',
        gpa: '3.84',
        highlights: [],
        provenance: imp,
      },
    ],
    projects: [
      {
        id: 'p-proj-1',
        name: 'CampusRoute',
        tagline: 'Accessible campus wayfinding web app',
        description: 'Step-free pathfinding used by 400+ students during orientation week.',
        outcome: '400+ active student users; Hackathon 1st Place.',
        repoUrl: 'https://github.com/priya-n-synth/campusroute',
        techStack: ['React', 'TypeScript', 'Three.js'],
        featured: true,
        provenance: imp,
      },
      {
        id: 'p-proj-2',
        name: 'MeshAudit CLI',
        tagline: 'CI triangle and texture budget checker',
        description: 'Validates glTF triangle caps and texture compression in pull requests.',
        outcome: 'Catches oversized assets prior to merge across 3 lab repos.',
        repoUrl: 'https://github.com/priya-n-synth/meshaudit',
        techStack: ['TypeScript', 'Node.js', 'Three.js'],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      {
        id: 'p-sk-1',
        name: 'React Three Fiber',
        category: '3D',
        level: 'core',
        evidenceIds: ['p-exp-1', 'p-proj-1'],
        provenance: imp,
      },
      {
        id: 'p-sk-2',
        name: 'TypeScript',
        category: 'Languages',
        level: 'core',
        evidenceIds: ['p-proj-1', 'p-proj-2'],
        provenance: imp,
      },
      {
        id: 'p-sk-3',
        name: 'C++',
        category: 'Systems',
        level: 'proficient',
        evidenceIds: ['p-edu-1'],
        provenance: imp,
      },
    ],
    awards: [],
    journal: [],
  });
}

function buildMateoProfile(): CareerProfileDoc {
  const imp = makeProvenance('imported', { ref: 'mateo-cv.docx', confidence: 0.95 });
  return CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Mateo Delgado',
      headline: 'Staff Product Designer · Design Systems & Spatial Interfaces',
      summary:
        'Product designer with 6 years shipping tokenized, WCAG AA accessible developer tools and print-grade workflows.',
      email: 'mateo.delgado@example.invalid',
      location: 'Portland, OR',
      website: 'https://mateodelgado.example.invalid',
      links: [
        {
          id: 'm-web',
          label: 'Portfolio',
          url: 'https://mateodelgado.example.invalid',
          kind: 'website',
          provenance: imp,
        },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'm-exp-1',
        company: 'Quarry Design Tools',
        role: 'Staff Product Designer',
        location: 'Portland, OR',
        startDate: '2023-03',
        current: true,
        highlights: [
          {
            id: 'm-h-1',
            text: 'Architected tokenized dark-first design system (42 WCAG AA components) adopted across 4 squads.',
            provenance: imp,
          },
          {
            id: 'm-h-2',
            text: 'Redesigned onboarding flow, lifting 10-minute first-publish activation from 31% to 54%.',
            provenance: imp,
          },
        ],
        provenance: imp,
      },
    ],
    education: [
      {
        id: 'm-edu-1',
        institution: 'Pacific Northwest College of Art',
        degree: 'B.F.A.',
        field: 'Communication Design',
        startDate: '2016-09',
        endDate: '2020-05',
        highlights: [],
        provenance: imp,
      },
    ],
    projects: [
      {
        id: 'm-proj-1',
        name: 'Quarry Canvas Inspector',
        tagline: 'Keyboard-first command palette & property inspector',
        description: 'Cut average property-editing clicks by 40% via structured command shortcuts.',
        outcome: '40% fewer interaction clicks across daily design tasks.',
        url: 'https://quarry-inspector.example.invalid',
        techStack: ['Design Systems', 'WCAG AA', 'Framer Motion'],
        featured: true,
        provenance: imp,
      },
      {
        id: 'm-proj-2',
        name: 'PaperTrail Export',
        tagline: 'Unified web & print CSS token pipeline',
        description: 'Ensures dark-mode portfolios render as crisp single-column recruiter documents.',
        outcome: 'Adopted by 90,000+ monthly active users.',
        url: 'https://papertrail.example.invalid',
        techStack: ['CSS Tokens', 'Typography', 'Print CSS'],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      {
        id: 'm-sk-1',
        name: 'Design Systems',
        category: 'Design',
        level: 'core',
        evidenceIds: ['m-exp-1', 'm-proj-1'],
        provenance: imp,
      },
      {
        id: 'm-sk-2',
        name: 'WCAG AA Accessibility',
        category: 'Quality',
        level: 'core',
        evidenceIds: ['m-exp-1'],
        provenance: imp,
      },
    ],
    awards: [],
    journal: [],
  });
}

export async function ensureSeeded(dbCtx: DatabaseContext): Promise<void> {
  const existingUsers = await dbCtx.db.select().from(users).limit(1);
  if (existingUsers.length === 0) {
    // 1. Seed templates
  const templateRows = [
    {
      key: 'cinematic',
      name: 'Cinematic',
      version: '1.0.0',
      kind: '3d',
      minPlan: 'free',
      isActive: true,
      configSchema: { description: 'Dark editorial showcase with WebGL2 particle hero, generative project plates, and Play mini-game.' },
    },
    {
      key: 'constellation',
      name: 'Constellation',
      version: '1.0.0',
      kind: '3d',
      minPlan: 'free',
      isActive: true,
      configSchema: { description: 'Skills as stars sized by evidence; hovering lights up linked projects.' },
    },
    {
      key: 'path',
      name: 'Path',
      version: '1.0.0',
      kind: '3d',
      minPlan: 'free',
      isActive: true,
      configSchema: { description: 'Career timeline rendered as a navigable spatial route with role landmarks.' },
    },
    {
      key: 'gallery',
      name: 'Gallery',
      version: '1.0.0',
      kind: '3d',
      minPlan: 'pro',
      isActive: true,
      configSchema: { description: 'Projects staged as framed architectural obsidian rooms sized by impact.' },
    },
  ];

  const insertedTemplates = new Map<TemplateKey, string>();
  for (const tpl of templateRows) {
    const [row] = await dbCtx.db.insert(templates).values(tpl).returning();
    if (row) {
      insertedTemplates.set(tpl.key as TemplateKey, row.id);
    }
  }

  // 2. Seed Demo + 2 synthetic users
  const seedSpecs: Array<{
    email: string;
    password: string;
    handle: string;
    subdomain: string;
    isDemo: boolean;
    plan: string;
    intakeRole: string;
    templateKey: TemplateKey;
    profile: CareerProfileDoc;
  }> = [
    {
      email: 'demo@signalfolio.local',
      password: 'DemoPass2026!',
      handle: 'demo',
      subdomain: 'demo',
      isDemo: true,
      plan: 'pro',
      intakeRole: 'developer',
      templateKey: 'constellation',
      profile: buildJordanProfile(),
    },
    {
      email: 'priya@example.invalid',
      password: 'SynthPass2026!',
      handle: 'priya',
      subdomain: 'priya',
      isDemo: false,
      plan: 'free',
      intakeRole: 'student',
      templateKey: 'path',
      profile: buildPriyaProfile(),
    },
    {
      email: 'mateo@example.invalid',
      password: 'SynthPass2026!',
      handle: 'mateo',
      subdomain: 'mateo',
      isDemo: false,
      plan: 'pro',
      intakeRole: 'designer',
      templateKey: 'gallery',
      profile: buildMateoProfile(),
    },
  ];

  for (const spec of seedSpecs) {
    const [u] = await dbCtx.db
      .insert(users)
      .values({
        email: spec.email,
        passwordHash: hashPassword(spec.password),
        name: spec.profile.basics.name,
        isDemo: spec.isDemo,
      })
      .returning();

    if (!u) continue;

    await dbCtx.db.insert(profiles).values({
      userId: u.id,
      handle: spec.handle,
      displayName: spec.profile.basics.name,
      plan: spec.plan,
      role: 'user',
      status: 'active',
      intakeRole: spec.intakeRole,
      emailConfirmedAt: new Date(),
    });

    const [cp] = await dbCtx.db
      .insert(careerProfiles)
      .values({
        userId: u.id,
        doc: spec.profile,
        schemaVersion: SCHEMA_VERSION,
        reviewedAt: new Date(),
      })
      .returning();

    if (!cp) continue;

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: u.id,
      doc: spec.profile,
      source: 'import',
    });

    const pDoc = createDefaultPortfolioDoc(`${spec.profile.basics.name}`, spec.templateKey);
    const [port] = await dbCtx.db
      .insert(portfolios)
      .values({
        userId: u.id,
        careerProfileId: cp.id,
        title: `${spec.profile.basics.name}`,
        subdomain: spec.subdomain,
        templateId: insertedTemplates.get(spec.templateKey) ?? null,
        draftDoc: pDoc,
        settings: { qualityOverride: 'auto', enable3D: true },
        status: 'published',
      })
      .returning();

    if (port) {
      const [snap] = await dbCtx.db
        .insert(portfolioSnapshots)
        .values({
          portfolioId: port.id,
          userId: u.id,
          version: 1,
          doc: pDoc,
          renderManifest: {
            subdomain: spec.subdomain,
            templateKey: spec.templateKey,
            profileSnapshot: spec.profile,
          },
        })
        .returning();

      if (snap) {
        await dbCtx.db
          .update(portfolios)
          .set({ currentSnapshotId: snap.id })
          .where(eq(portfolios.id, port.id));
      }

      // Also publish each sample persona in the flagship Cinematic template
      const cinSub = `${spec.subdomain}-cinematic`;
      const cinDoc = createDefaultPortfolioDoc(`${spec.profile.basics.name}`, 'cinematic');
      cinDoc.defaultMode = 'immersive';
      cinDoc.cinematic = {
        accentPair: spec.subdomain === 'mateo' ? 'crimson-amber' : spec.subdomain === 'priya' ? 'ruby-cyan' : 'red-orange',
        fontPair: spec.subdomain === 'mateo' ? 'bricolage-jakarta' : spec.subdomain === 'priya' ? 'space-inter' : 'syne-jakarta',
        heroTreatment: spec.profile.basics.portrait ? 'photo-particles' : 'name-particles',
        enableLoader: true,
        enableMarquee: true,
        enableGame: true,
        gamePhrase: '',
        contactLine1: "Let's build",
        contactAccentWord: 'something',
        contactLine2: 'worth remembering.',
      };
      const [cinPort] = await dbCtx.db
        .insert(portfolios)
        .values({
          userId: u.id,
          careerProfileId: cp.id,
          title: `${spec.profile.basics.name} · Cinematic`,
          subdomain: cinSub,
          templateId: insertedTemplates.get('cinematic') ?? null,
          draftDoc: cinDoc,
          settings: { qualityOverride: 'auto', enable3D: true },
          status: 'published',
        })
        .returning();
      if (cinPort) {
        const [cinSnap] = await dbCtx.db
          .insert(portfolioSnapshots)
          .values({
            portfolioId: cinPort.id,
            userId: u.id,
            version: 1,
            doc: cinDoc,
            renderManifest: {
              subdomain: cinSub,
              templateKey: 'cinematic',
              profileSnapshot: spec.profile,
            },
          })
          .returning();
        if (cinSnap) {
          await dbCtx.db
            .update(portfolios)
            .set({ currentSnapshotId: cinSnap.id })
            .where(eq(portfolios.id, cinPort.id));
        }
      }

      // Seed initial privacy-friendly analytics rollup for demo user
      if (spec.isDemo) {
        const today = new Date();
        for (let i = 6; i >= 0; i -= 1) {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          const isoDate = d.toISOString().slice(0, 10);
          await dbCtx.db.insert(analyticsDaily).values({
            portfolioId: port.id,
            userId: u.id,
            date: isoDate,
            views: 12 + (6 - i) * 5,
            approxUniques: 9 + (6 - i) * 3,
            referrers: {
              'github.com': 4 + (6 - i),
              direct: 5 + (6 - i) * 2,
              'linkedin.com': 3 + (6 - i),
            },
            linkViews: {
              'Recruiter General': 7 + (6 - i) * 2,
              'Northwind Staff Role': 5 + (6 - i),
            },
            sectionViews: {
              hero: 12 + (6 - i) * 4,
              projects: 10 + (6 - i) * 3,
              experience: 8 + (6 - i) * 2,
              skills: 6 + (6 - i),
            },
          });
        }
      }
    }
  }
  }

  // 3. Seed 4 rich extracurricular world personas (maya-galaxy, devon-journey, arishta-hall, samira-campus)
  const cinTplRows = await dbCtx.db
    .select({ id: templates.id })
    .from(templates)
    .where(eq(templates.key, 'cinematic'))
    .limit(1);
  await ensureRichWorldPersonasSeeded(
    dbCtx,
    buildSyntheticMonochromePortrait,
    cinTplRows[0]?.id ?? null,
  );

  // 4. Idempotently ensure default local admin exists
  const existingAdmin = await dbCtx.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'admin@signalfolio.local'))
    .limit(1);
  if (existingAdmin.length === 0) {
    await ensureAdminAccount(dbCtx, {
      email: 'admin@signalfolio.local',
      password: 'AdminPass2026!',
      name: 'SignalFolio Admin',
    });
  }

  // 4. Idempotently ensure system feature switches and quota overrides exist
  const switchesMeta = await dbCtx.db
    .select()
    .from(systemMeta)
    .where(eq(systemMeta.key, 'feature_switches'))
    .limit(1);
  if (switchesMeta.length === 0) {
    await dbCtx.db.insert(systemMeta).values({
      key: 'feature_switches',
      value: JSON.stringify(DEFAULT_FEATURE_SWITCHES),
    });
  }

  const quotaMeta = await dbCtx.db
    .select()
    .from(systemMeta)
    .where(eq(systemMeta.key, 'quota_overrides'))
    .limit(1);
  if (quotaMeta.length === 0) {
    await dbCtx.db.insert(systemMeta).values({
      key: 'quota_overrides',
      value: JSON.stringify(DEFAULT_QUOTA_OVERRIDES),
    });
  }

  // 5. Seed one initial moderation report on mateo so /admin -> Reports has non-empty review state
  const existingReports = await dbCtx.db.select({ id: portfolioReports.id }).from(portfolioReports).limit(1);
  if (existingReports.length === 0) {
    const mateoPort = await dbCtx.db
      .select({ id: portfolios.id })
      .from(portfolios)
      .where(eq(portfolios.subdomain, 'mateo'))
      .limit(1);
    if (mateoPort[0]) {
      await dbCtx.db.insert(portfolioReports).values({
        portfolioId: mateoPort[0].id,
        reason: 'other',
        details: 'Synthetic moderation queue seed: verify attribution links on PaperTrail Export.',
        status: 'open',
      });
    }
  }

  // 6. Optional local git-ignored showcase (seed/private/profile.json) if supplied on disk
  try {
    const privatePath = path.resolve(process.cwd(), '../../seed/private/profile.json');
    if (fs.existsSync(privatePath)) {
      const rawJson = JSON.parse(fs.readFileSync(privatePath, 'utf-8')) as unknown;
      const parsedPriv = CareerProfileDocSchema.safeParse(rawJson);
      if (parsedPriv.success) {
        const demoRows = await dbCtx.db
          .select()
          .from(users)
          .where(eq(users.email, 'demo@signalfolio.local'))
          .limit(1);
        const demoUser = demoRows[0];
        if (demoUser) {
          const existingPriv = await dbCtx.db
            .select({ id: portfolios.id })
            .from(portfolios)
            .where(eq(portfolios.subdomain, 'owner-showcase'))
            .limit(1);
          if (existingPriv.length === 0) {
            const [privCp] = await dbCtx.db
              .insert(careerProfiles)
              .values({
                userId: demoUser.id,
                doc: parsedPriv.data,
                schemaVersion: SCHEMA_VERSION,
                reviewedAt: new Date(),
              })
              .returning();
            if (privCp) {
              const privDoc = createDefaultPortfolioDoc(parsedPriv.data.basics.name, 'cinematic');
              privDoc.defaultMode = 'immersive';
              const [privPort] = await dbCtx.db
                .insert(portfolios)
                .values({
                  userId: demoUser.id,
                  careerProfileId: privCp.id,
                  title: `${parsedPriv.data.basics.name} · Private Showcase`,
                  subdomain: 'owner-showcase',
                  draftDoc: privDoc,
                  settings: { qualityOverride: 'auto', enable3D: true },
                  status: 'published',
                })
                .returning();
              if (privPort) {
                const [privSnap] = await dbCtx.db
                  .insert(portfolioSnapshots)
                  .values({
                    portfolioId: privPort.id,
                    userId: demoUser.id,
                    version: 1,
                    doc: privDoc,
                    renderManifest: {
                      subdomain: 'owner-showcase',
                      templateKey: 'cinematic',
                      profileSnapshot: parsedPriv.data,
                    },
                  })
                  .returning();
                if (privSnap) {
                  await dbCtx.db
                    .update(portfolios)
                    .set({ currentSnapshotId: privSnap.id })
                    .where(eq(portfolios.id, privPort.id));
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // ignore missing or unreadable local private seed
  }

  // Update seed_version marker
  const existingMeta = await dbCtx.db
    .select()
    .from(systemMeta)
    .where(eq(systemMeta.key, 'seed_version'));
  if (existingMeta.length === 0) {
    await dbCtx.db.insert(systemMeta).values({ key: 'seed_version', value: 'phase-rbac-1' });
  } else {
    await dbCtx.db
      .update(systemMeta)
      .set({ value: 'phase-rbac-1', updatedAt: new Date() })
      .where(eq(systemMeta.key, 'seed_version'));
  }
}

export async function runSeed(pgliteDir?: string): Promise<void> {
  const dir = pgliteDir ?? process.env.PGLITE_DIR ?? path.resolve(process.cwd(), '../../.data/pglite');
  const ctx = await createDatabase(dir);
  try {
    await ensureSeeded(ctx);
    console.log('Seed completed (phase-A1).');
  } finally {
    await ctx.close();
  }
}

if (process.argv[1]?.endsWith('seed.ts')) {
  runSeed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}
