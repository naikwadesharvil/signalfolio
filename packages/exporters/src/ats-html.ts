import { ACTIVITY_TYPE_LABELS, type ActivityItem, type CareerProfileDoc, type ProjectItem } from '@signalfolio/schema';
import { escapeHtml } from '@signalfolio/renderer';

export interface AtsExportOptions {
  titleSuffix?: string;
  highlightedProjectIds?: string[];
  highlightedActivityIds?: string[];
}

export function renderAtsResumeHtml(
  profile: CareerProfileDoc,
  options: AtsExportOptions = {},
): string {
  const orderedProjects: ProjectItem[] = options.highlightedProjectIds?.length
    ? [
        ...options.highlightedProjectIds
          .map((id) => profile.projects.find((p) => p.id === id))
          .filter((p): p is ProjectItem => Boolean(p)),
        ...profile.projects.filter((p) => !options.highlightedProjectIds?.includes(p.id)),
      ]
    : profile.projects;

  const visibleActivities: ActivityItem[] = (profile.activities ?? [])
    .filter((a) => a.visibility !== 'hidden')
    .sort((a, b) => a.order - b.order);
  const orderedActivities: ActivityItem[] = options.highlightedActivityIds?.length
    ? [
        ...options.highlightedActivityIds
          .map((id) => visibleActivities.find((a) => a.id === id))
          .filter((a): a is ActivityItem => Boolean(a)),
        ...visibleActivities.filter((a) => !options.highlightedActivityIds?.includes(a.id)),
      ]
    : visibleActivities;

  const contactParts = [
    profile.basics.email,
    profile.basics.phone,
    profile.basics.location,
    profile.basics.website,
    ...profile.basics.links.map((l) => l.url),
  ].filter((x): x is string => Boolean(x && x.trim()));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(profile.basics.name)} — Resume</title>
  <style>
    @page { size: letter; margin: 0.55in 0.6in; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #14161A;
      background: #FFFFFF;
      font-family: 'Inter', Arial, Helvetica, sans-serif;
      font-size: 10.5pt;
      line-height: 1.42;
    }
    h1 { font-size: 18pt; margin: 0 0 2pt; letter-spacing: -0.01em; }
    .headline { font-size: 10.5pt; color: #3A404D; margin: 0 0 4pt; }
    .contact { font-size: 9pt; color: #525866; margin: 0 0 12pt; }
    h2 {
      font-size: 10pt;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      border-bottom: 1px solid #D4D4D8;
      padding-bottom: 2pt;
      margin: 12pt 0 6pt;
    }
    .entry { margin-bottom: 8pt; page-break-inside: avoid; }
    .entry-head { font-weight: 600; font-size: 10.5pt; }
    .entry-meta { font-size: 9.5pt; color: #525866; }
    ul { margin: 3pt 0 0; padding-left: 14pt; }
    li { margin-bottom: 2pt; }
    p { margin: 3pt 0; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(profile.basics.name)}${options.titleSuffix ? ` — ${escapeHtml(options.titleSuffix)}` : ''}</h1>
    ${profile.basics.headline ? `<p class="headline">${escapeHtml(profile.basics.headline)}</p>` : ''}
    ${contactParts.length > 0 ? `<p class="contact">${contactParts.map(escapeHtml).join(' | ')}</p>` : ''}
  </header>

  ${
    profile.basics.summary
      ? `<section>
          <h2>Summary</h2>
          <p>${escapeHtml(profile.basics.summary)}</p>
        </section>`
      : ''
  }

  ${
    profile.experience.length > 0
      ? `<section>
          <h2>Experience</h2>
          ${profile.experience
            .map(
              (exp) => `<div class="entry">
                <div class="entry-head">${escapeHtml(exp.role)} — ${escapeHtml(exp.company)}</div>
                <div class="entry-meta">${escapeHtml(exp.startDate)} – ${exp.current ? 'Present' : escapeHtml(exp.endDate || '')}${exp.location ? ` | ${escapeHtml(exp.location)}` : ''}</div>
                ${exp.summary ? `<p>${escapeHtml(exp.summary)}</p>` : ''}
                ${exp.highlights.length > 0 ? `<ul>${exp.highlights.map((h) => `<li>${escapeHtml(h.text)}</li>`).join('')}</ul>` : ''}
              </div>`,
            )
            .join('')}
        </section>`
      : ''
  }

  ${
    orderedProjects.length > 0
      ? `<section>
          <h2>Projects</h2>
          ${orderedProjects
            .map(
              (proj) => `<div class="entry">
                <div class="entry-head">${escapeHtml(proj.name)}${proj.role ? ` (${escapeHtml(proj.role)})` : ''}</div>
                ${proj.tagline ? `<p>${escapeHtml(proj.tagline)}</p>` : ''}
                ${proj.outcome ? `<p>Outcome: ${escapeHtml(proj.outcome)}</p>` : ''}
                ${proj.techStack.length > 0 ? `<div class="entry-meta">Tech: ${proj.techStack.map(escapeHtml).join(', ')}</div>` : ''}
              </div>`,
            )
            .join('')}
        </section>`
      : ''
  }

  ${
    profile.education.length > 0
      ? `<section>
          <h2>Education</h2>
          ${profile.education
            .map(
              (edu) => `<div class="entry">
                <div class="entry-head">${escapeHtml(edu.degree)}${edu.field ? ` in ${escapeHtml(edu.field)}` : ''} — ${escapeHtml(edu.institution)}</div>
                ${edu.startDate || edu.endDate || edu.gpa ? `<div class="entry-meta">${[edu.startDate && edu.endDate ? `${edu.startDate} – ${edu.endDate}` : edu.endDate || edu.startDate, edu.gpa ? `GPA: ${edu.gpa}` : null].filter(Boolean).map((v) => escapeHtml(v!)).join(' | ')}</div>` : ''}
              </div>`,
            )
            .join('')}
        </section>`
      : ''
  }

  ${
    profile.skills.length > 0
      ? `<section>
          <h2>Skills</h2>
          <p>${profile.skills.map((s) => escapeHtml(s.name)).join(', ')}</p>
        </section>`
      : ''
  }

  ${
    orderedActivities.length > 0
      ? `<section>
          <h2>Leadership, Extracurriculars &amp; Certifications</h2>
          ${orderedActivities
            .map((act) => {
              const dateMeta = [act.startDate, act.endDate].filter(Boolean).join(' – ');
              const meta = [ACTIVITY_TYPE_LABELS[act.type], act.organization, dateMeta].filter(Boolean).join(' | ');
              return `<div class="entry">
                <div class="entry-head">${escapeHtml(act.title)}${act.role ? ` — ${escapeHtml(act.role)}` : ''}</div>
                ${meta ? `<div class="entry-meta">${escapeHtml(meta)}</div>` : ''}
                ${act.description ? `<p>${escapeHtml(act.description)}</p>` : ''}
                ${act.impact ? `<p>Outcome: ${escapeHtml(act.impact)}</p>` : ''}
              </div>`;
            })
            .join('')}
        </section>`
      : ''
  }
</body>
</html>`;
}
