import type { PortfolioDoc } from './portfolio.js';

export interface PortfolioDiffItem {
  id: string;
  field: string;
  label: string;
  before: string;
  after: string;
  kind: 'changed' | 'added' | 'removed';
}

export function diffPortfolioDocs(
  base: PortfolioDoc,
  target: PortfolioDoc,
): PortfolioDiffItem[] {
  const diffs: PortfolioDiffItem[] = [];

  const scalarFields: Array<{ key: keyof PortfolioDoc; label: string }> = [
    { key: 'title', label: 'Portfolio Title' },
    { key: 'templateKey', label: '3D Template' },
    { key: 'palette', label: 'Color Palette' },
    { key: 'density', label: 'Layout Density' },
    { key: 'motionIntensity', label: 'Motion Intensity' },
    { key: 'cameraMode', label: '3D Camera Mode' },
    { key: 'defaultMode', label: 'Default Delivery Mode' },
    { key: 'showMadeWithBadge', label: 'Made-with Badge' },
  ];

  for (const { key, label } of scalarFields) {
    const a = String(base[key]);
    const b = String(target[key]);
    if (a !== b) {
      diffs.push({
        id: `scalar-${String(key)}`,
        field: String(key),
        label,
        before: a,
        after: b,
        kind: 'changed',
      });
    }
  }

  if ((base.seo.title ?? '') !== (target.seo.title ?? '')) {
    diffs.push({
      id: 'seo-title',
      field: 'seo.title',
      label: 'SEO Title',
      before: base.seo.title || '(empty)',
      after: target.seo.title || '(empty)',
      kind: 'changed',
    });
  }

  if ((base.seo.description ?? '') !== (target.seo.description ?? '')) {
    diffs.push({
      id: 'seo-description',
      field: 'seo.description',
      label: 'SEO Meta Description',
      before: base.seo.description || '(empty)',
      after: target.seo.description || '(empty)',
      kind: 'changed',
    });
  }

  const baseSections = new Map(base.sections.map((s, idx) => [s.id, { s, idx }]));
  const targetSections = new Map(target.sections.map((s, idx) => [s.id, { s, idx }]));

  for (const [id, { s, idx }] of targetSections.entries()) {
    const prev = baseSections.get(id);
    if (!prev) {
      diffs.push({
        id: `sec-add-${id}`,
        field: `sections.${id}`,
        label: `Section "${s.title}"`,
        before: 'Absent',
        after: `Added (#${idx + 1}, ${s.visible ? 'visible' : 'hidden'})`,
        kind: 'added',
      });
    } else {
      if (prev.s.title !== s.title) {
        diffs.push({
          id: `sec-title-${id}`,
          field: `sections.${id}.title`,
          label: `Section Title (${s.kind})`,
          before: prev.s.title,
          after: s.title,
          kind: 'changed',
        });
      }
      if (prev.s.visible !== s.visible) {
        diffs.push({
          id: `sec-vis-${id}`,
          field: `sections.${id}.visible`,
          label: `Visibility · ${s.title}`,
          before: prev.s.visible ? 'Visible' : 'Hidden',
          after: s.visible ? 'Visible' : 'Hidden',
          kind: 'changed',
        });
      }
      if (prev.idx !== idx) {
        diffs.push({
          id: `sec-ord-${id}`,
          field: `sections.${id}.order`,
          label: `Order · ${s.title}`,
          before: `Position #${prev.idx + 1}`,
          after: `Position #${idx + 1}`,
          kind: 'changed',
        });
      }
    }
  }

  for (const [id, { s }] of baseSections.entries()) {
    if (!targetSections.has(id)) {
      diffs.push({
        id: `sec-rem-${id}`,
        field: `sections.${id}`,
        label: `Section "${s.title}"`,
        before: 'Present',
        after: 'Removed',
        kind: 'removed',
      });
    }
  }

  const baseConfirmed = base.claims.filter((c) => c.status !== 'unsupported').length;
  const targetConfirmed = target.claims.filter((c) => c.status !== 'unsupported').length;
  if (
    base.claims.length !== target.claims.length ||
    baseConfirmed !== targetConfirmed
  ) {
    diffs.push({
      id: 'claims-summary',
      field: 'claims',
      label: 'Claims Ledger',
      before: `${base.claims.length} total (${baseConfirmed} grounded)`,
      after: `${target.claims.length} total (${targetConfirmed} grounded)`,
      kind: 'changed',
    });
  }

  return diffs;
}
