import { eq } from 'drizzle-orm';
import {
  CareerProfileDocSchema,
  SCHEMA_VERSION,
  createDefaultPortfolioDoc,
  makeProvenance,
  type CareerProfileDoc,
  type PortraitData,
  type WorldKey,
} from '@signalfolio/schema';
import type { DatabaseContext } from './client.js';
import {
  careerProfileRevisions,
  careerProfiles,
  portfolioSnapshots,
  portfolios,
  profiles,
  users,
} from './schema.js';
import { hashPassword } from '../auth/crypto.js';

interface ExtraPersonaSpec {
  email: string;
  handle: string;
  subdomain: string;
  intakeRole: string;
  worldKey: Exclude<WorldKey, 'none' | 'hub'>;
  accentPair: 'red-orange' | 'crimson-amber' | 'ruby-cyan' | 'indigo-lime';
  profile: CareerProfileDoc;
}

function buildPersonaSpecs(
  makePortrait: (name: string) => PortraitData,
): ExtraPersonaSpec[] {
  const imp = makeProvenance('imported', { ref: 'synthetic-seed.pdf', confidence: 0.96 });
  const typed = makeProvenance('typed', { ref: 'student-activity-log' });

  const maya: CareerProfileDoc = CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Maya Lin',
      headline: 'CS Student Leader · Distributed Club Systems & Robotics Mentoring',
      summary:
        'Undergraduate computer science lead coordinating 300+ student builders across hackathons, peer workshops, and campus infrastructure tools.',
      email: 'maya.lin@example.invalid',
      location: 'Ann Arbor, MI',
      portrait: makePortrait('Maya Lin'),
      links: [
        { id: 'm-gh', label: 'GitHub', url: 'https://github.com/maya-lin-synth', kind: 'github', provenance: imp },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'm-exp-1',
        company: 'Great Lakes Telemetry Lab',
        role: 'Undergraduate SWE Intern',
        location: 'Ann Arbor, MI',
        startDate: '2025-05',
        endDate: '2025-08',
        current: false,
        highlights: [
          { id: 'm-h-1', text: 'Cut dashboard cold-load latency by 38% across 12 sensor streams.', provenance: imp },
        ],
        provenance: imp,
      },
    ],
    education: [
      {
        id: 'm-edu-1',
        institution: 'Huron State University',
        degree: 'B.S.',
        field: 'Computer Science',
        startDate: '2023-09',
        endDate: '2027-05',
        gpa: '3.92',
        highlights: [],
        provenance: imp,
      },
    ],
    projects: [
      {
        id: 'm-proj-1',
        name: 'QueueCheck',
        tagline: 'Live office-hours queue allocator',
        description: 'Balances TA sessions for 600+ enrolled students weekly.',
        outcome: 'Cut median TA wait times from 34m to 9m.',
        techStack: ['TypeScript', 'React', 'PostgreSQL'],
        repoUrl: 'https://github.com/maya-lin-synth/queuecheck',
        highlights: [],
        media: [],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      { id: 'm-sk-1', name: 'TypeScript', category: 'Languages', level: 'core', evidenceIds: ['m-proj-1', 'm-act-2'], provenance: imp },
      { id: 'm-sk-2', name: 'React', category: 'Frontend', level: 'core', evidenceIds: ['m-proj-1'], provenance: imp },
      { id: 'm-sk-3', name: 'Leadership', category: 'Community', level: 'core', evidenceIds: ['m-act-1', 'm-act-3'], provenance: typed },
      { id: 'm-sk-4', name: 'ROS2', category: 'Robotics', level: 'proficient', evidenceIds: ['m-act-3'], provenance: typed },
    ],
    activities: [
      {
        id: 'm-act-1',
        type: 'club_leadership',
        title: 'ACM Student Chapter President',
        organization: 'Huron ACM',
        role: 'President',
        startDate: '2025-09',
        endDate: '2026-05',
        description: 'Led weekly systems workshops and annual career symposium for 320 students.',
        impact: 'Doubled freshman workshop retention from 42% to 84%.',
        skills: ['Leadership'],
        relatedProjectIds: [],
        evidenceIds: ['m-ev-1'],
        visibility: 'public',
        order: 0,
        provenance: typed,
      },
      {
        id: 'm-act-2',
        type: 'hackathon',
        title: 'Midwest Civic Hack 1st Place',
        organization: 'CivicCode Foundation',
        role: 'Lead Engineer',
        startDate: '2025-11',
        description: 'Built transit accessibility visualizer in 36 hours.',
        impact: 'Winner out of 68 regional student teams.',
        skills: ['TypeScript'],
        relatedProjectIds: ['m-proj-1'],
        evidenceIds: ['m-ev-2'],
        visibility: 'public',
        order: 1,
        provenance: typed,
      },
      {
        id: 'm-act-3',
        type: 'mentoring',
        title: 'FIRST Robotics High-School Mentor',
        organization: 'Washtenaw Robotics',
        role: 'Software Mentor',
        startDate: '2024-10',
        description: 'Coached 18 high school students on autonomous vision and PID tuning.',
        impact: 'Regional finalists 2025.',
        skills: ['Leadership', 'ROS2'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 2,
        provenance: typed,
      },
    ],
    evidence: [
      {
        id: 'm-ev-1',
        kind: 'link',
        title: 'ACM Annual Symposium Program',
        url: 'https://acm-huron.example.invalid/symposium',
        trustLevel: 2,
        checkStatus: 'ok',
        checkedTitle: 'Huron ACM Annual Symposium',
        sourceMeta: 'Link checked (synthetic snapshot)',
        createdAt: '2026-01-10T00:00:00.000Z',
      },
      {
        id: 'm-ev-2',
        kind: 'link',
        title: 'Civic Hack Winning Repository',
        url: 'https://github.com/maya-lin-synth/queuecheck',
        trustLevel: 3,
        checkStatus: 'ok',
        checkedTitle: 'github.com/maya-lin-synth/queuecheck',
        sourceMeta: 'Source-confirmed repository ownership',
        createdAt: '2026-01-12T00:00:00.000Z',
      },
    ],
    awards: [
      { id: 'm-aw-1', title: 'Dean’s Honor List (6 Semesters)', issuer: 'Huron State University', date: '2026-01', summary: 'Top 5% academic standing.', provenance: imp },
    ],
    journal: [],
  });

  const devon: CareerProfileDoc = CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Devon Brooks',
      headline: 'Hackathon Regular & Open-Source Tooling Builder',
      summary:
        'Rapid prototyping engineer with 7 weekend builds, open-source developer CLIs, and real-time audio/canvas experiments.',
      email: 'devon.brooks@example.invalid',
      location: 'Portland, OR',
      portrait: makePortrait('Devon Brooks'),
      links: [
        { id: 'd-gh', label: 'GitHub', url: 'https://github.com/devon-b-synth', kind: 'github', provenance: imp },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'd-exp-1',
        company: 'ParcelFlow Systems',
        role: 'Junior Product Engineer',
        location: 'Portland, OR',
        startDate: '2024-06',
        current: true,
        highlights: [
          { id: 'd-h-1', text: 'Shipped webhook replay inspector cutting support resolution time by 52%.', provenance: imp },
        ],
        provenance: imp,
      },
    ],
    education: [
      { id: 'd-edu-1', institution: 'Cascade Polytechnic', degree: 'B.S.', field: 'Software Engineering', startDate: '2020-09', endDate: '2024-05', highlights: [], provenance: imp },
    ],
    projects: [
      {
        id: 'd-proj-1',
        name: 'DiffRay',
        tagline: 'Terminal visual AST diff tool',
        description: 'Color-highlighted structural diffs for TypeScript PR reviews.',
        outcome: '1.1k GitHub stars across OSS contributors.',
        techStack: ['Rust', 'TypeScript'],
        repoUrl: 'https://github.com/devon-b-synth/diffray',
        highlights: [],
        media: [],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      { id: 'd-sk-1', name: 'Rust', category: 'Systems', level: 'core', evidenceIds: ['d-proj-1'], provenance: imp },
      { id: 'd-sk-2', name: 'TypeScript', category: 'Languages', level: 'core', evidenceIds: ['d-proj-1', 'd-exp-1'], provenance: imp },
      { id: 'd-sk-3', name: 'WebAudio', category: 'Graphics', level: 'proficient', evidenceIds: ['d-act-2'], provenance: typed },
    ],
    activities: [
      {
        id: 'd-act-1',
        type: 'hackathon',
        title: 'Cascadia Hack Best Developer Tool',
        organization: 'Cascadia DevGuild',
        role: 'Solo Builder',
        startDate: '2023-03',
        description: 'Created offline-first SQLite query explainer in 24h.',
        impact: 'Best Developer Tool out of 45 entries.',
        skills: ['Rust'],
        relatedProjectIds: [],
        evidenceIds: ['d-ev-1'],
        visibility: 'public',
        order: 0,
        provenance: typed,
      },
      {
        id: 'd-act-2',
        type: 'hackathon',
        title: 'SynthWave Browser Audio Jam',
        organization: 'WebAudio Portland',
        role: 'Co-creator',
        startDate: '2025-02',
        description: 'Zero-dependency WebAudio step sequencer with MIDI export.',
        impact: 'Audience Choice Winner.',
        skills: ['WebAudio'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 1,
        provenance: typed,
      },
      {
        id: 'd-act-3',
        type: 'open_source',
        title: 'Maintainer · tiny-sse-parser',
        organization: 'Open Source',
        role: 'Core Maintainer',
        startDate: '2025-09',
        description: 'Maintains spec-compliant Server-Sent Events parser with 100% branch tests.',
        impact: 'Zero open security advisories.',
        skills: ['TypeScript'],
        relatedProjectIds: ['d-proj-1'],
        evidenceIds: [],
        visibility: 'public',
        order: 2,
        provenance: typed,
      },
    ],
    evidence: [
      {
        id: 'd-ev-1',
        kind: 'link',
        title: 'Hackathon Judge Endorsement',
        url: 'https://cascadia-hack.example.invalid/2023',
        trustLevel: 4,
        checkStatus: 'ok',
        endorsement: {
          endorserName: 'Hannah Sato (Track Judge)',
          relation: 'Hackathon Track Lead',
          note: 'Delivered the cleanest live demo without mocks.',
          endorsedAt: '2026-01-15T00:00:00.000Z',
        },
        sourceMeta: 'Endorsed by Hannah Sato (Track Judge), identity not verified',
        createdAt: '2026-01-15T00:00:00.000Z',
      },
    ],
    awards: [],
    journal: [],
  });

  const arishta: CareerProfileDoc = CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Dr. Arishta Sen',
      headline: 'Machine Learning Systems Researcher · Sparse Verification & Quantization',
      summary:
        'Published researcher focusing on deterministic neural verifier bounds, low-bit quantization, and reproducible evaluation benchmarks.',
      email: 'arishta.sen@example.invalid',
      location: 'Cambridge, MA',
      portrait: makePortrait('Dr. Arishta Sen'),
      links: [
        { id: 'a-gh', label: 'GitHub', url: 'https://github.com/arishta-sen-synth', kind: 'github', provenance: imp },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 'a-exp-1',
        company: 'Charles River AI Lab',
        role: 'Postdoctoral Research Fellow',
        location: 'Cambridge, MA',
        startDate: '2025-01',
        current: true,
        highlights: [
          { id: 'a-h-1', text: 'Co-authored open quantization verifier benchmark adopted by 14 university labs.', provenance: imp },
        ],
        provenance: imp,
      },
    ],
    education: [
      { id: 'a-edu-1', institution: 'New England Institute of Science', degree: 'Ph.D.', field: 'Computer Science', startDate: '2020-09', endDate: '2024-12', highlights: [], provenance: imp },
    ],
    projects: [
      {
        id: 'a-proj-1',
        name: 'QuantGuard Suite',
        tagline: 'Deterministic INT4/INT8 parity verifier',
        description: 'Open benchmark suite verifying numerical drift tolerances offline.',
        outcome: 'Peer-reviewed artifact badge (Reproducible).',
        techStack: ['Python', 'PyTorch', 'C++'],
        repoUrl: 'https://github.com/arishta-sen-synth/quantguard',
        highlights: [],
        media: [],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      { id: 'a-sk-1', name: 'Python', category: 'ML', level: 'core', evidenceIds: ['a-proj-1', 'a-act-1'], provenance: imp },
      { id: 'a-sk-2', name: 'PyTorch', category: 'ML', level: 'core', evidenceIds: ['a-proj-1'], provenance: imp },
      { id: 'a-sk-3', name: 'Technical Writing', category: 'Research', level: 'core', evidenceIds: ['a-act-1', 'a-act-2'], provenance: typed },
    ],
    activities: [
      {
        id: 'a-act-1',
        type: 'research',
        title: 'Main Track Paper · Deterministic Quantization Bounds',
        organization: 'MLSys Symposium',
        role: 'First Author',
        startDate: '2025-04',
        description: 'Proved tight error bounds for block-wise post-training quantization.',
        impact: '48 citations in first 12 months.',
        skills: ['Python', 'Technical Writing'],
        relatedProjectIds: ['a-proj-1'],
        evidenceIds: ['a-ev-1'],
        visibility: 'public',
        order: 0,
        provenance: typed,
      },
      {
        id: 'a-act-2',
        type: 'talk_event',
        title: 'Keynote · Reproducible Small Models Workshop',
        organization: 'OpenEval Summit',
        role: 'Invited Speaker',
        startDate: '2026-02',
        description: 'Presented fixture-driven offline evaluation without proprietary cloud calls.',
        impact: '180 attendees.',
        skills: ['Technical Writing'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 1,
        provenance: typed,
      },
      {
        id: 'a-act-3',
        type: 'scholarship_award',
        title: 'National Systems Doctoral Fellowship',
        organization: 'Computing Research Council',
        role: 'Fellow',
        startDate: '2023-09',
        endDate: '2024-12',
        description: 'Merit fellowship funding final-year formal methods verification research.',
        impact: 'Awarded to 12 doctoral candidates nationwide.',
        skills: [],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 2,
        provenance: typed,
      },
    ],
    evidence: [
      {
        id: 'a-ev-1',
        kind: 'link',
        title: 'Preprint & Artifact Appendix',
        url: 'https://arxiv.example.invalid/quant-bounds',
        trustLevel: 2,
        checkStatus: 'ok',
        checkedTitle: 'Deterministic Quantization Bounds Preprint',
        sourceMeta: 'Link checked (synthetic snapshot)',
        createdAt: '2026-01-20T00:00:00.000Z',
      },
    ],
    awards: [
      { id: 'a-aw-1', title: 'Best Artifact Evaluation Award', issuer: 'MLSys Symposium', date: '2025-04', summary: 'All experiments reproduced within 15 minutes.', provenance: imp },
    ],
    journal: [],
  });

  const samira: CareerProfileDoc = CareerProfileDocSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    basics: {
      name: 'Samira Patel',
      headline: 'Civic Tech Engineer · Volunteering, Accessibility & Community STEM',
      summary:
        'Full-stack developer dedicating weekends to civic open-data portals, digital literacy camps, and WCAG accessibility audits for nonprofits.',
      email: 'samira.patel@example.invalid',
      location: 'Chicago, IL',
      portrait: makePortrait('Samira Patel'),
      links: [
        { id: 's-gh', label: 'GitHub', url: 'https://github.com/samira-p-synth', kind: 'github', provenance: imp },
      ],
      provenance: imp,
    },
    experience: [
      {
        id: 's-exp-1',
        company: 'Midwest Civic Studio',
        role: 'Accessibility & Full-Stack Engineer',
        location: 'Chicago, IL',
        startDate: '2024-03',
        current: true,
        highlights: [
          { id: 's-h-1', text: 'Brought 6 public transit forms to WCAG 2.2 AA compliance.', provenance: imp },
        ],
        provenance: imp,
      },
    ],
    education: [
      { id: 's-edu-1', institution: 'Lakefront University', degree: 'B.S.', field: 'Human-Centered Computing', startDate: '2020-09', endDate: '2024-02', highlights: [], provenance: imp },
    ],
    projects: [
      {
        id: 's-proj-1',
        name: 'ShelterMap',
        tagline: 'Accessible mobile intake finder',
        description: 'Zero-JS SSR emergency resource locator supporting screen readers.',
        outcome: 'Adopted by 5 neighborhood aid clinics.',
        techStack: ['TypeScript', 'Accessibility', 'PostgreSQL'],
        repoUrl: 'https://github.com/samira-p-synth/sheltermap',
        highlights: [],
        media: [],
        featured: true,
        provenance: imp,
      },
    ],
    skills: [
      { id: 's-sk-1', name: 'Accessibility', category: 'UX & Standards', level: 'core', evidenceIds: ['s-proj-1', 's-act-3'], provenance: imp },
      { id: 's-sk-2', name: 'TypeScript', category: 'Languages', level: 'core', evidenceIds: ['s-proj-1'], provenance: imp },
      { id: 's-sk-3', name: 'Community Facilitation', category: 'Outreach', level: 'core', evidenceIds: ['s-act-1', 's-act-2'], provenance: typed },
    ],
    activities: [
      {
        id: 's-act-1',
        type: 'volunteering',
        title: 'Chicago Neighborhood STEM Saturday Founder',
        organization: 'SouthSide Youth Code',
        role: 'Lead Volunteer Coordinator',
        startDate: '2023-06',
        description: 'Organized bi-weekly coding clinics and refurbished 40 laptops for middle schoolers.',
        impact: '140 students completed introductory web projects.',
        skills: ['Community Facilitation'],
        relatedProjectIds: [],
        evidenceIds: ['s-ev-1'],
        visibility: 'public',
        order: 0,
        provenance: typed,
      },
      {
        id: 's-act-2',
        type: 'mentoring',
        title: 'Civic Tech Fellows Career Coach',
        organization: 'CivicCode Chicago',
        role: 'Volunteer Mentor',
        startDate: '2024-09',
        description: 'Conducts portfolio critiques and resume accessibility workshops.',
        impact: 'Mentored 12 career switchers into engineering roles.',
        skills: ['Community Facilitation'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 1,
        provenance: typed,
      },
      {
        id: 's-act-3',
        type: 'certification',
        title: 'IAAP Certified Professional in Accessibility (CPACC)',
        organization: 'IAAP',
        role: 'Certified Practitioner',
        startDate: '2025-05',
        description: 'Credential covering universal design, WCAG 2.2, and assistive technologies.',
        impact: 'Audit sign-off authority on public grant projects.',
        skills: ['Accessibility'],
        relatedProjectIds: ['s-proj-1'],
        evidenceIds: [],
        visibility: 'public',
        order: 2,
        provenance: typed,
      },
      {
        id: 's-act-4',
        type: 'hackathon',
        title: 'OpenTransit Accessible Routing Civic Sprint',
        organization: 'Chicago Transit Open Data',
        role: 'Backend Volunteer',
        startDate: '2025-10',
        description: 'Integrated real-time elevator outage alerts into open GTFS feeds.',
        impact: 'Merged into civic open-data feed.',
        skills: ['TypeScript'],
        relatedProjectIds: [],
        evidenceIds: [],
        visibility: 'public',
        order: 3,
        provenance: typed,
      },
    ],
    evidence: [
      {
        id: 's-ev-1',
        kind: 'link',
        title: 'SouthSide Youth Code Annual Impact Note',
        url: 'https://southside-code.example.invalid/2025',
        trustLevel: 2,
        checkStatus: 'ok',
        checkedTitle: 'SouthSide Youth Code 2025 Impact',
        sourceMeta: 'Link checked (synthetic snapshot)',
        createdAt: '2026-01-25T00:00:00.000Z',
      },
    ],
    awards: [],
    journal: [],
  });

  return [
    {
      email: 'maya.lin@example.invalid',
      handle: 'maya-galaxy',
      subdomain: 'maya-galaxy',
      intakeRole: 'student',
      worldKey: 'galaxy',
      accentPair: 'ruby-cyan',
      profile: maya,
    },
    {
      email: 'devon.brooks@example.invalid',
      handle: 'devon-journey',
      subdomain: 'devon-journey',
      intakeRole: 'developer',
      worldKey: 'journey',
      accentPair: 'crimson-amber',
      profile: devon,
    },
    {
      email: 'arishta.sen@example.invalid',
      handle: 'arishta-hall',
      subdomain: 'arishta-hall',
      intakeRole: 'developer',
      worldKey: 'hall',
      accentPair: 'red-orange',
      profile: arishta,
    },
    {
      email: 'samira.patel@example.invalid',
      handle: 'samira-campus',
      subdomain: 'samira-campus',
      intakeRole: 'developer',
      worldKey: 'campus',
      accentPair: 'indigo-lime',
      profile: samira,
    },
  ];
}

export async function ensureRichWorldPersonasSeeded(
  dbCtx: DatabaseContext,
  makePortrait: (name: string) => PortraitData,
  cinematicTemplateId: string | null,
): Promise<void> {
  // Fast check: skip immediately if first persona already seeded
  const existing = await dbCtx.db
    .select({ id: portfolios.id })
    .from(portfolios)
    .where(eq(portfolios.subdomain, 'maya-galaxy'))
    .limit(1);
  if (existing.length > 0) return;

  const specs = buildPersonaSpecs(makePortrait);
  const passwordHash = hashPassword('SynthPass2026!');

  for (const spec of specs) {
    const existingUsers = await dbCtx.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, spec.email))
      .limit(1);
    if (existingUsers.length > 0) continue;

    const [u] = await dbCtx.db
      .insert(users)
      .values({
        email: spec.email,
        passwordHash,
        name: spec.profile.basics.name,
        isDemo: false,
      })
      .returning();
    if (!u) continue;

    await dbCtx.db.insert(profiles).values({
      userId: u.id,
      handle: spec.handle,
      displayName: spec.profile.basics.name,
      plan: 'pro',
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
        revision: 1,
        reviewedAt: new Date(),
      })
      .returning();
    if (!cp) continue;

    await dbCtx.db.insert(careerProfileRevisions).values({
      careerProfileId: cp.id,
      userId: u.id,
      revision: 1,
      doc: spec.profile,
      source: 'seed-persona',
    });

    const pDoc = createDefaultPortfolioDoc(spec.profile.basics.name, 'cinematic');
    pDoc.defaultMode = 'immersive';
    pDoc.worldKey = spec.worldKey;
    pDoc.cinematic = {
      accentPair: spec.accentPair,
      fontPair: 'syne-jakarta',
      heroTreatment: 'photo-particles',
      enableLoader: false,
      enableMarquee: true,
      enableGame: true,
      gamePhrase: '',
      contactLine1: "Let's build",
      contactAccentWord: 'together',
      contactLine2: 'now',
    };

    const [port] = await dbCtx.db
      .insert(portfolios)
      .values({
        userId: u.id,
        careerProfileId: cp.id,
        title: spec.profile.basics.name,
        subdomain: spec.subdomain,
        templateId: cinematicTemplateId,
        draftDoc: pDoc,
        settings: { qualityOverride: 'auto', enable3D: true },
        status: 'published',
      })
      .returning();
    if (!port) continue;

    const [snap] = await dbCtx.db
      .insert(portfolioSnapshots)
      .values({
        portfolioId: port.id,
        userId: u.id,
        version: 1,
        doc: pDoc,
        renderManifest: {
          subdomain: spec.subdomain,
          templateKey: 'cinematic',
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
  }
}
