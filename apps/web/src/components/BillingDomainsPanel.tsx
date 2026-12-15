import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useToast } from '@signalfolio/ui';
import type { PortfolioRow } from '../types.js';

interface BillingStatus {
  isStub: boolean;
  stubNotice: string;
  plan: string;
  limits: {
    maxPortfolios: number | null;
    aiMonthlyCalls: number;
    proTemplates: string[];
    customDomainStubs: boolean;
  };
}

interface DomainRow {
  id: string;
  portfolioId: string;
  hostname: string;
  verificationToken: string;
  status: string;
  tlsStatus: string;
  instructions: {
    cname: { host: string; value: string };
    txt: { host: string; value: string };
  };
}

export function BillingDomainsPanel({
  portfolios,
  onPlanChanged,
}: {
  portfolios: PortfolioRow[];
  onPlanChanged?: () => void;
}) {
  const { pushToast } = useToast();
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [domainsList, setDomainsList] = useState<DomainRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyPlan, setBusyPlan] = useState(false);

  const [selectedPortId, setSelectedPortId] = useState(portfolios[0]?.id ?? '');
  const [hostnameDraft, setHostnameDraft] = useState('');
  const [addingDomain, setAddingDomain] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, dRes] = await Promise.all([
        fetch('/api/billing/status', { credentials: 'include' }),
        fetch('/api/domains', { credentials: 'include' }),
      ]);
      if (bRes.ok) {
        setBilling((await bRes.json()) as BillingStatus);
      }
      if (dRes.ok) {
        const dJson = (await dRes.json()) as { domains: DomainRow[] };
        setDomainsList(dJson.domains);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCheckoutStub(targetPlan: 'free' | 'pro', simulateFailure = false) {
    setBusyPlan(true);
    try {
      const res = await fetch('/api/billing/checkout-stub', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ targetPlan, simulateFailure }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.message ?? json.error ?? 'Billing stub request failed');
      }
      await loadData();
      onPlanChanged?.();
      pushToast({
        title: `Plan switched to ${targetPlan.toUpperCase()} (local stub)`,
        description: json.message,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Simulated billing declined',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'warn',
      });
    } finally {
      setBusyPlan(false);
    }
  }

  async function handleAddDomain(e: React.FormEvent) {
    e.preventDefault();
    const portId = selectedPortId || portfolios[0]?.id;
    if (!portId || !hostnameDraft.trim()) return;
    setAddingDomain(true);
    try {
      const res = await fetch('/api/domains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ portfolioId: portId, hostname: hostnameDraft.trim() }),
      });
      const json = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        throw new Error(json.message ?? json.error ?? 'Could not add domain stub');
      }
      setHostnameDraft('');
      await loadData();
      pushToast({
        title: 'Custom domain added to local stub',
        description: 'Run the fake DNS checker once you inspect the TXT & CNAME instructions.',
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: 'Domain setup blocked',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setAddingDomain(false);
    }
  }

  async function handleCheckDnsStub(id: string, simulateTxtPresent: boolean) {
    setCheckingId(id);
    try {
      const res = await fetch(`/api/domains/${id}/check-stub`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ simulateTxtPresent }),
      });
      const json = (await res.json()) as { message?: string };
      await loadData();
      pushToast({
        title: simulateTxtPresent ? 'Stub DNS check passed' : 'Stub DNS check pending',
        description: json.message,
        tone: simulateTxtPresent ? 'ok' : 'warn',
      });
    } finally {
      setCheckingId(null);
    }
  }

  async function handleDeleteDomain(id: string) {
    await fetch(`/api/domains/${id}`, { method: 'DELETE', credentials: 'include' });
    await loadData();
  }

  return (
    <div className="space-y-5" data-testid="billing-domains-stubs">
      {/* Clear Local Stub Banner */}
      <div className="rounded-xl border border-[var(--cool)]/40 bg-[var(--surface-2)] px-4 py-3 flex items-start gap-2.5 text-xs">
        <Info className="w-4 h-4 text-[var(--cool)] shrink-0 mt-0.5" />
        <div>
          <span className="font-mono-data font-semibold text-[var(--cool)]">LOCAL STUBS</span>
          <span className="text-[var(--text-muted)]">
            {' '}
            — Simulated billing &amp; fake DNS checker for offline/local testing only. No real payments, live DNS queries, or TLS issuance happen here.
          </span>
        </div>
      </div>

      {/* Billing Plan Stub */}
      <section className="hairline-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[var(--signal)]" />
              Plan &amp; Billing (Fake Payment Stub)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Test Free vs Pro tier gating locally without connecting Stripe or spending money.
            </p>
          </div>
          {billing && (
            <span
              data-testid="billing-plan-badge"
              className="font-mono-data text-xs px-3 py-1 rounded-full border border-[var(--signal)]/40 bg-[var(--surface-2)] text-[var(--signal)]"
            >
              PLAN: {billing.plan.toUpperCase()}
            </span>
          )}
        </div>

        {loading && !billing ? (
          <div className="text-xs text-[var(--text-muted)] py-2">Loading plan stub…</div>
        ) : billing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2">
              <div className="font-medium text-sm">Free Tier</div>
              <ul className="space-y-1 text-[var(--text-muted)]">
                <li>• Up to 2 portfolios (Constellation &amp; Path 3D)</li>
                <li>• 25 AI Studio calls / month</li>
                <li>• Full ATS PDF, DOCX, JSON &amp; Static ZIP exports (always free)</li>
              </ul>
              <button
                type="button"
                disabled={busyPlan || billing.plan === 'free'}
                onClick={() => void handleCheckoutStub('free')}
                data-testid="stub-downgrade-free"
                className="mt-2 px-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-1)] disabled:opacity-40 hover:border-[var(--signal)]"
              >
                {billing.plan === 'free' ? 'Current plan' : 'Switch to Free (stub)'}
              </button>
            </div>

            <div className="rounded-xl border border-[var(--signal)]/40 bg-[var(--surface-2)] p-4 space-y-2">
              <div className="font-medium text-sm text-[var(--signal)]">Pro Tier (Simulated)</div>
              <ul className="space-y-1 text-[var(--text-muted)]">
                <li>• Unlimited portfolios + Gallery 3D architecture rooms</li>
                <li>• 250 AI Studio calls / month</li>
                <li>• Custom domain DNS stub workflows</li>
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyPlan || billing.plan === 'pro'}
                  onClick={() => void handleCheckoutStub('pro')}
                  data-testid="stub-upgrade-pro"
                  className="px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40"
                  style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
                >
                  {billing.plan === 'pro' ? 'Pro active (stub)' : 'Simulate Pro upgrade ($0)'}
                </button>
                <button
                  type="button"
                  disabled={busyPlan}
                  onClick={() => void handleCheckoutStub('pro', true)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--warn)]"
                >
                  Simulate card decline
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Custom Domain DNS Stub */}
      <section className="hairline-card rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--signal)]" />
            Custom Domains (Local DNS Checker Stub)
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Simulate mapping a custom hostname to a portfolio. Checked locally by a fake DNS responder — never confirms live ownership.
          </p>
        </div>

        <form onSubmit={(e) => void handleAddDomain(e)} className="flex flex-wrap gap-2 text-xs">
          <select
            aria-label="Portfolio for custom domain"
            value={selectedPortId || portfolios[0]?.id || ''}
            onChange={(e) => setSelectedPortId(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"
          >
            {portfolios.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.subdomain}.localhost)
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={hostnameDraft}
            onChange={(e) => setHostnameDraft(e.target.value.toLowerCase())}
            placeholder="portfolio.example.invalid"
            className="flex-1 min-w-[200px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 font-mono-data"
          />
          <button
            type="submit"
            disabled={addingDomain || portfolios.length === 0}
            data-testid="add-domain-stub-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold disabled:opacity-40"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            {addingDomain && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Add domain stub
          </button>
        </form>

        {domainsList.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-muted)]">
            No custom domain stubs added yet.
          </div>
        ) : (
          <ul className="space-y-3">
            {domainsList.map((d) => (
              <li
                key={d.id}
                data-testid={`domain-row-${d.hostname}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-data font-semibold text-sm">{d.hostname}</div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 font-mono-data text-[10px] px-2.5 py-0.5 rounded-full border ${
                        d.status === 'stub_passed'
                          ? 'border-[var(--ok)]/40 text-[var(--ok)]'
                          : 'border-[var(--warn)]/40 text-[var(--warn)]'
                      }`}
                    >
                      {d.status === 'stub_passed' && <CheckCircle2 className="w-3 h-3" />}
                      {d.status === 'stub_passed'
                        ? 'Stub check passed (simulated DNS)'
                        : 'Pending TXT record (stub)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDomain(d.id)}
                      aria-label={`Remove ${d.hostname}`}
                      className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="rounded-lg bg-[var(--surface-1)] border border-[var(--border)] p-2.5 font-mono-data text-[11px] space-y-1 text-[var(--text-muted)]">
                  <div>
                    CNAME: <span className="text-[var(--text)]">{d.instructions.cname.host}</span> →{' '}
                    <span className="text-[var(--cool)]">{d.instructions.cname.value}</span>
                  </div>
                  <div className="break-all">
                    TXT: <span className="text-[var(--text)]">{d.instructions.txt.host}</span> ={' '}
                    <span className="text-[var(--signal)]">{d.instructions.txt.value}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={checkingId === d.id}
                    onClick={() => void handleCheckDnsStub(d.id, true)}
                    data-testid={`check-dns-pass-${d.hostname}`}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-md border border-[var(--signal)] text-[var(--signal)] hover:bg-[var(--surface-1)]"
                  >
                    <RefreshCw className={`w-3 h-3 ${checkingId === d.id ? 'animate-spin' : ''}`} />
                    Run fake DNS check (simulate TXT present)
                  </button>
                  <button
                    type="button"
                    disabled={checkingId === d.id}
                    onClick={() => void handleCheckDnsStub(d.id, false)}
                    className="px-3 py-1 rounded-md border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    Simulate missing TXT
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
