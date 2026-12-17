import { useCallback, useEffect, useState } from 'react';
import { Compass, TrendingUp, Wrench } from 'lucide-react';
import { useToast } from '@signalfolio/ui';
import type { NavDestination } from '../types.js';

interface RoleOption {
  key: string;
  label: string;
}

interface IntelligenceReport {
  disclaimer: string;
  targetRole: {
    key: string;
    label: string;
    expectedSkills: string[];
    expectedActivityTypes: string[];
  };
  coveredSkills: string[];
  missingExpectedSkills: string[];
  unsupportedSkills: Array<{ id: string; name: string }>;
  itemsWithoutEvidenceOrOutcome: Array<{ kind: 'project' | 'activity'; id: string; title: string }>;
  emptyCategories: string[];
  staleItems: Array<{ kind: 'experience' | 'activity'; id: string; title: string; date: string }>;
  prioritizedActions: Array<{
    id: string;
    priority: 'high' | 'medium' | 'low';
    category: string;
    title: string;
    detail: string;
    fixSection: string;
    quickFix?: {
      kind: 'link-matching-evidence' | 'add-expected-skill';
      label: string;
      targetId: string;
    };
  }>;
}

interface GrowthPoint {
  revision: number;
  date: string;
  source: string;
  projectsCount: number;
  skillsCount: number;
  activitiesCount: number;
  evidenceCount: number;
  checkedEvidenceCount: number;
}

export function CareerIntelligencePanel({
  onNavigate,
  onFixed,
}: {
  onNavigate: (dest: NavDestination) => void;
  onFixed: () => void;
}) {
  const { pushToast } = useToast();
  const [roleKey, setRoleKey] = useState('full-stack-engineer');
  const [customSkills, setCustomSkills] = useState('');
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [report, setReport] = useState<IntelligenceReport | null>(null);
  const [growth, setGrowth] = useState<GrowthPoint[]>([]);
  const [loading, setLoading] = useState(true);

  const loadIntelligence = useCallback(async (role: string, custom: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ role });
      if (custom.trim()) qs.set('customSkills', custom.trim());
      const res = await fetch(`/api/career-profile/intelligence?${qs.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        roles: RoleOption[];
        report: IntelligenceReport;
        growth: GrowthPoint[];
      };
      setRoles(json.roles);
      setReport(json.report);
      setGrowth(json.growth);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntelligence(roleKey, customSkills);
  }, [loadIntelligence, roleKey, customSkills]);

  async function applyQuickFix(kind: 'link-matching-evidence' | 'add-expected-skill', targetId: string) {
    const res = await fetch('/api/career-profile/intelligence/quick-fix', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ kind, targetId }),
    });
    if (res.ok) {
      pushToast({ title: 'Applied Career Intelligence fix', tone: 'ok' });
      void loadIntelligence(roleKey, customSkills);
      onFixed();
    }
  }

  return (
    <section className="hairline-card rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--signal)] font-mono-data text-[10px] uppercase tracking-wider">
            <Compass className="w-3.5 h-3.5" />
            <span>Career Intelligence · Deterministic Guidance</span>
          </div>
          <h2 className="text-base font-semibold mt-0.5">Role Alignment &amp; Growth</h2>
          <p className="text-[11px] text-[var(--text-muted)]">
            {report?.disclaimer ?? 'Guidance against role expectations — not a score or candidate ranking.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Target career role"
            value={roleKey}
            onChange={(e) => {
              setRoleKey(e.target.value);
              setCustomSkills('');
            }}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5"
          >
            {(roles.length > 0 ? roles : [{ key: 'full-stack-engineer', label: 'Full-Stack Engineer' }]).map(
              (r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ),
            )}
          </select>
          <input
            type="text"
            aria-label="Customize expected role skills"
            value={customSkills}
            onChange={(e) => setCustomSkills(e.target.value)}
            placeholder="Custom skills override (comma-separated)"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 w-56"
          />
        </div>
      </div>

      {loading || !report ? (
        <div className="text-xs text-[var(--text-muted)]">Evaluating Career Profile against role expectations...</div>
      ) : (
        <>
          {/* Coverage overview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="text-[var(--text-muted)]">Role Skill Coverage</div>
              <div className="font-semibold text-sm mt-1">
                {report.coveredSkills.length} of {report.targetRole.expectedSkills.length} practiced
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
                {report.coveredSkills.join(', ') || 'None mapped yet'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="text-[var(--text-muted)]">Unsupported Skills</div>
              <div className="font-semibold text-sm mt-1">
                {report.unsupportedSkills.length} unlinked
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
                {report.unsupportedSkills.map((s) => s.name).join(', ') || 'All skills linked'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="text-[var(--text-muted)]">Items Missing Proof</div>
              <div className="font-semibold text-sm mt-1">
                {report.itemsWithoutEvidenceOrOutcome.length} item(s)
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1 truncate">
                {report.emptyCategories[0] ?? 'All key categories populated'}
              </div>
            </div>
          </div>

          {/* Prioritized Concrete Actions */}
          <div className="space-y-2 text-xs">
            <div className="font-medium text-[var(--text-muted)]">Prioritized Actions</div>
            {report.prioritizedActions.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
                No major evidence gaps detected for {report.targetRole.label}.
              </div>
            ) : (
              <ul className="space-y-2">
                {report.prioritizedActions.map((act) => (
                  <li
                    key={act.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-mono-data uppercase px-1.5 py-0.5 rounded border ${
                            act.priority === 'high'
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                              : act.priority === 'medium'
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                : 'border-[var(--border)] text-[var(--text-muted)]'
                          }`}
                        >
                          {act.priority} · {act.category}
                        </span>
                        <span className="font-semibold">{act.title}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">{act.detail}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {act.quickFix && (
                        <button
                          type="button"
                          onClick={() =>
                            void applyQuickFix(act.quickFix!.kind, act.quickFix!.targetId)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--signal)] text-[#09090B] font-semibold"
                        >
                          <Wrench className="w-3 h-3" />
                          {act.quickFix.label}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('career-profile')}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] hover:border-[var(--signal)]"
                      >
                        Edit in Profile
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Longitudinal Growth View */}
          {growth.length > 0 && (
            <div className="pt-3 border-t border-[var(--border)] space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium">
                <TrendingUp className="w-3.5 h-3.5 text-[var(--cool)]" />
                <span>Career Profile Growth ({growth.length} revision snapshots)</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {growth.slice(-4).map((pt) => (
                  <div
                    key={`${pt.revision}-${pt.date}`}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 space-y-0.5"
                  >
                    <div className="font-mono-data text-[10px] text-[var(--signal)]">
                      rev #{pt.revision} · {pt.date}
                    </div>
                    <div className="text-[11px]">
                      {pt.projectsCount} proj · {pt.activitiesCount} extras · {pt.skillsCount} skills
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Evidence: {pt.evidenceCount} ({pt.checkedEvidenceCount} checked)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
