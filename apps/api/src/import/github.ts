import { makeProvenance, type ProjectItem, type SkillItem } from '@signalfolio/schema';

export interface GithubImportResult {
  username: string;
  mode: 'live' | 'mock';
  projects: ProjectItem[];
  skills: SkillItem[];
}

function buildMockRepos(username: string): GithubImportResult {
  const clean = username.replace(/[^a-zA-Z0-9-]/g, '') || 'developer';
  const prov = makeProvenance('github', { ref: `github.com/${clean}` });

  const projects: ProjectItem[] = [
    {
      id: `gh-${clean}-1`,
      name: 'EdgePulse',
      tagline: 'Zero-cookie edge telemetry collector with PGlite rollups',
      description:
        'Imported from repository README: lightweight privacy-preserving analytics collector written in TypeScript and Hono.',
      role: 'Author',
      outcome: '142 stars · <1.2ms request overhead',
      repoUrl: `https://github.com/${clean}/edgepulse`,
      techStack: ['TypeScript', 'Hono', 'PostgreSQL'],
      highlights: [
        {
          id: `gh-${clean}-1-h1`,
          text: 'README excerpt: Aggregates daily views using salted visitor hashes without cookies.',
          provenance: prov,
        },
      ],
      media: [],
      featured: true,
      provenance: prov,
    },
    {
      id: `gh-${clean}-2`,
      name: 'MeshBudget',
      tagline: 'CI triangle and gzipped bundle gate for Three.js apps',
      description:
        'Imported from repository README: automated Playwright + Vite analyzer enforcing frame rate and asset caps.',
      role: 'Maintainer',
      outcome: '89 stars · Used across 14 WebGL starter repos',
      repoUrl: `https://github.com/${clean}/meshbudget`,
      techStack: ['Three.js', 'TypeScript', 'Playwright'],
      highlights: [
        {
          id: `gh-${clean}-2-h1`,
          text: 'README excerpt: Fails PRs when procedural scene exceeds 40k triangles.',
          provenance: prov,
        },
      ],
      media: [],
      featured: true,
      provenance: prov,
    },
  ];

  const skills: SkillItem[] = [
    {
      id: `gh-sk-1`,
      name: 'TypeScript',
      level: 'core',
      evidenceIds: projects.map((p) => p.id),
      provenance: prov,
    },
    {
      id: `gh-sk-2`,
      name: 'Three.js',
      level: 'proficient',
      evidenceIds: [projects[1]!.id],
      provenance: prov,
    },
  ];

  return { username: clean, mode: 'mock', projects, skills };
}

export async function importGithubRepos(username: string): Promise<GithubImportResult> {
  const clean = username.trim().replace(/^@/, '');
  const token = process.env.GITHUB_TOKEN ?? process.env.GITHUB_CLIENT_SECRET;

  // Deterministic mock mode when no token or synthetic handle
  if (!token || clean.endsWith('-synth') || clean === 'demo') {
    return buildMockRepos(clean);
  }

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(clean)}/repos?sort=updated&per_page=6`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'SignalFolio-Importer',
        },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!res.ok) return buildMockRepos(clean);
    const repos = (await res.json()) as Array<{
      id: number;
      name: string;
      description: string | null;
      html_url: string;
      homepage: string | null;
      language: string | null;
      stargazers_count: number;
    }>;
    if (!Array.isArray(repos) || repos.length === 0) {
      return buildMockRepos(clean);
    }

    const prov = makeProvenance('github', { ref: `github.com/${clean}` });
    const projects: ProjectItem[] = repos.slice(0, 5).map((r) => ({
      id: `gh-${r.id}`,
      name: r.name,
      tagline: r.description ?? 'Public GitHub repository',
      description: r.description ?? 'Imported public GitHub repository.',
      outcome: r.stargazers_count > 0 ? `${r.stargazers_count} GitHub stars` : undefined,
      url: r.homepage ?? '',
      repoUrl: r.html_url,
      techStack: r.language ? [r.language] : [],
      highlights: [],
      media: [],
      featured: r.stargazers_count > 0,
      provenance: prov,
    }));

    const langs = Array.from(new Set(repos.map((r) => r.language).filter((l): l is string => Boolean(l))));
    const skills: SkillItem[] = langs.map((lang, idx) => ({
      id: `gh-lang-${idx + 1}`,
      name: lang,
      level: 'proficient',
      evidenceIds: projects.filter((p) => p.techStack.includes(lang)).map((p) => p.id),
      provenance: prov,
    }));

    return { username: clean, mode: 'live', projects, skills };
  } catch {
    return buildMockRepos(clean);
  }
}
