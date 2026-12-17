import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { ACTIVITY_TYPE_LABELS, type CareerProfileDoc } from '@signalfolio/schema';

function sectionHeading(title: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 80 },
    border: {
      bottom: { color: 'D1D5DB', size: 6, style: BorderStyle.SINGLE },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 20,
        color: '14161A',
      }),
    ],
  });
}

function bulletParagraph(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 50 },
    children: [new TextRun({ text, size: 20, color: '272B33' })],
  });
}

export async function exportResumeDocxBuffer(profile: CareerProfileDoc): Promise<Buffer> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: profile.basics.name,
          bold: true,
          size: 36,
          color: '111318',
        }),
      ],
    }),
  );

  if (profile.basics.headline) {
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: profile.basics.headline,
            size: 22,
            color: '4A5160',
          }),
        ],
      }),
    );
  }

  const contactParts = [
    profile.basics.email,
    profile.basics.phone,
    profile.basics.location,
    profile.basics.website,
    ...profile.basics.links.map((l) => `${l.label}: ${l.url}`),
  ].filter(Boolean);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: contactParts.join('  |  '),
            size: 18,
            color: '525866',
          }),
        ],
      }),
    );
  }

  if (profile.basics.summary) {
    children.push(sectionHeading('Summary'));
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [new TextRun({ text: profile.basics.summary, size: 20, color: '272B33' })],
      }),
    );
  }

  if (profile.experience.length > 0) {
    children.push(sectionHeading('Experience'));
    for (const exp of profile.experience) {
      const dates = `${exp.startDate} – ${exp.current ? 'Present' : exp.endDate || 'Present'}`;
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          children: [
            new TextRun({ text: `${exp.role}`, bold: true, size: 22, color: '14161A' }),
            new TextRun({ text: `  ·  ${exp.company}`, size: 21, color: '374151' }),
            new TextRun({ text: `  (${dates})`, size: 18, color: '6B7280' }),
          ],
        }),
      );
      if (exp.summary) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: exp.summary, size: 20, color: '374151' })],
          }),
        );
      }
      for (const h of exp.highlights) {
        children.push(bulletParagraph(h.text));
      }
    }
  }

  if (profile.projects.length > 0) {
    children.push(sectionHeading('Selected Projects'));
    for (const proj of profile.projects) {
      const stack = proj.techStack.length > 0 ? ` [${proj.techStack.join(', ')}]` : '';
      children.push(
        new Paragraph({
          spacing: { before: 90, after: 30 },
          children: [
            new TextRun({ text: proj.name, bold: true, size: 21, color: '14161A' }),
            new TextRun({
              text: proj.outcome ? ` — ${proj.outcome}` : proj.tagline ? ` — ${proj.tagline}` : '',
              size: 20,
              color: '374151',
            }),
            new TextRun({ text: stack, size: 18, color: '6B7280' }),
          ],
        }),
      );
      if (proj.description) {
        children.push(bulletParagraph(proj.description));
      }
      for (const h of proj.highlights) {
        children.push(bulletParagraph(h.text));
      }
    }
  }

  if (profile.skills.length > 0) {
    children.push(sectionHeading('Skills'));
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: profile.skills.map((s) => s.name).join(' · '),
            size: 20,
            color: '272B33',
          }),
        ],
      }),
    );
  }

  if (profile.education.length > 0) {
    children.push(sectionHeading('Education'));
    for (const edu of profile.education) {
      const dates = [edu.startDate, edu.endDate].filter(Boolean).join(' – ');
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 40 },
          children: [
            new TextRun({ text: edu.degree, bold: true, size: 21, color: '14161A' }),
            new TextRun({
              text: edu.field ? ` in ${edu.field}` : '',
              size: 20,
              color: '374151',
            }),
            new TextRun({
              text: ` — ${edu.institution}${dates ? ` (${dates})` : ''}`,
              size: 20,
              color: '4B5563',
            }),
          ],
        }),
      );
    }
  }

  const visibleActivities = (profile.activities ?? [])
    .filter((a) => a.visibility !== 'hidden')
    .sort((a, b) => a.order - b.order);

  if (visibleActivities.length > 0) {
    children.push(sectionHeading('Leadership, Extracurriculars & Certifications'));
    for (const act of visibleActivities) {
      const dates = [act.startDate, act.endDate].filter(Boolean).join(' – ');
      const meta = [ACTIVITY_TYPE_LABELS[act.type], act.organization, dates].filter(Boolean).join(' · ');
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 30 },
          children: [
            new TextRun({ text: act.title, bold: true, size: 21, color: '14161A' }),
            new TextRun({ text: act.role ? ` — ${act.role}` : '', size: 20, color: '374151' }),
            new TextRun({ text: meta ? ` (${meta})` : '', size: 18, color: '6B7280' }),
          ],
        }),
      );
      if (act.description) children.push(bulletParagraph(act.description));
      if (act.impact) children.push(bulletParagraph(`Outcome: ${act.impact}`));
    }
  }

  if (profile.awards.length > 0) {
    children.push(sectionHeading('Honors & Awards'));
    for (const aw of profile.awards) {
      children.push(
        bulletParagraph(
          `${aw.title}${aw.issuer ? ` — ${aw.issuer}` : ''}${aw.date ? ` (${aw.date})` : ''}`,
        ),
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
