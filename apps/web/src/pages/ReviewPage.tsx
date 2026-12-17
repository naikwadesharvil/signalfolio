import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type { CareerProfileDoc, PortfolioDoc } from '@signalfolio/schema';
import type { WorldNodeItem } from '@signalfolio/scenes';
import { ToastProvider, useToast } from '@signalfolio/ui';
import { CheckCircle2, MessageSquare, Send, Shield } from 'lucide-react';
import { useChannel } from '../lib/realtime.js';

const LazyWorldStage = lazy(() =>
  import('@signalfolio/scenes').then((m) => ({ default: m.WorldStage })),
);

interface ReviewCommentRow {
  id: string;
  authorName: string;
  authorRole: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  body: string;
  resolved: boolean;
  createdAt: string;
}

interface ReviewPayload {
  link: { id: string; label: string; role: 'view' | 'comment'; expiresAt: string };
  portfolio: { id: string; title: string; subdomain: string; draftDoc: PortfolioDoc };
  profile: CareerProfileDoc;
  comments: ReviewCommentRow[];
}

function ReviewWorkspace({ token }: { token: string }) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [authorName, setAuthorName] = useState(() => {
    try {
      return sessionStorage.getItem('sf_reviewer_name') ?? '';
    } catch {
      return '';
    }
  });
  const [targetType, setTargetType] = useState<'item' | 'section' | 'general'>('section');
  const [targetId, setTargetId] = useState('overview');
  const [targetLabel, setTargetLabel] = useState('Overview');
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);

  const loadReview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(token)}`);
      const json = (await res.json()) as ReviewPayload & { message?: string; error?: string };
      if (!res.ok) throw new Error(json.message ?? json.error ?? 'Review link unavailable');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load review page');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadReview();
  }, [loadReview]);

  const { status: liveStatus } = useChannel(
    [`review:${token}`],
    (env) => {
      if (env.type === 'comment.added') {
        const cm = env.data['comment'] as ReviewCommentRow | undefined;
        if (cm) {
          setData((prev) =>
            prev && !prev.comments.some((c) => c.id === cm.id)
              ? { ...prev, comments: [cm, ...prev.comments] }
              : prev,
          );
        }
      } else if (env.type === 'comment.resolved') {
        const cid = String(env.data['commentId'] ?? '');
        const resolved = Boolean(env.data['resolved']);
        setData((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.map((c) => (c.id === cid ? { ...c, resolved } : c)),
              }
            : prev,
        );
      }
    },
    Boolean(token && data),
  );

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!data || data.link.role !== 'comment') return;
    setPosting(true);
    try {
      try {
        sessionStorage.setItem('sf_reviewer_name', authorName.trim());
      } catch {
        // ignore storage errors
      }
      const res = await fetch(`/api/review/${encodeURIComponent(token)}/comments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          authorName,
          targetType,
          targetId,
          targetLabel,
          body,
        }),
      });
      const json = (await res.json()) as {
        comment?: ReviewCommentRow;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.comment) {
        throw new Error(json.message ?? json.error ?? 'Failed to post feedback');
      }
      setData((prev) =>
        prev && !prev.comments.some((c) => c.id === json.comment!.id)
          ? { ...prev, comments: [json.comment!, ...prev.comments] }
          : prev,
      );
      setBody('');
      pushToast({ title: 'Feedback posted live', tone: 'ok' });
    } catch (err) {
      pushToast({
        title: 'Could not post comment',
        description: err instanceof Error ? err.message : 'Error',
        tone: 'danger',
      });
    } finally {
      setPosting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050506] text-[#F4F4F5] flex items-center justify-center text-sm">
        Loading review workspace...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#050506] text-[#F4F4F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-white/15 bg-[#0C0C0E] p-6 space-y-2 text-center">
          <h1 className="text-base font-semibold">Review Link Unavailable</h1>
          <p className="text-xs text-[#8C8C95]">{error ?? 'This link may have expired or been revoked.'}</p>
        </div>
      </div>
    );
  }

  const worldKey =
    data.portfolio.draftDoc.worldKey && data.portfolio.draftDoc.worldKey !== 'none'
      ? data.portfolio.draftDoc.worldKey
      : 'galaxy';

  return (
    <div className="min-h-screen bg-[#050506] text-[#F4F4F5] p-4 md:p-6">
      <header className="max-w-7xl mx-auto mb-5 pb-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-data uppercase tracking-wider text-[#C6F24E]">
            Live Review · {data.link.label} ({data.link.role === 'comment' ? 'Can comment' : 'View only'})
          </div>
          <h1 className="text-lg font-semibold mt-0.5">{data.portfolio.title}</h1>
        </div>
        <span className="text-[11px] font-mono-data px-2.5 py-1 rounded-full border border-white/15 bg-[#0C0C0E] text-[#9BA3B4]">
          SSE: {liveStatus}
        </span>
      </header>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Interactive 3D World */}
        <div className="lg:col-span-8 space-y-3">
          <Suspense
            fallback={
              <div className="h-[520px] rounded-xl border border-white/10 bg-[#0C0C0E] flex items-center justify-center text-xs text-[#8C8C95]">
                Loading 3D review world...
              </div>
            }
          >
            <LazyWorldStage
              profile={data.profile}
              worldKey={worldKey}
              height={520}
              onSelectItem={(item: WorldNodeItem | null) => {
                if (item) {
                  setTargetType('item');
                  setTargetId(item.id);
                  setTargetLabel(item.title);
                }
              }}
            />
          </Suspense>

          <div className="rounded-xl border border-white/10 bg-[#0C0C0E] p-4 space-y-2 text-xs">
            <div className="font-semibold text-sm">{data.profile.basics.name}</div>
            <div className="text-[#9BA3B4]">{data.profile.basics.headline}</div>
            <p className="text-[#D4D4D8] leading-relaxed">{data.profile.basics.summary}</p>
          </div>
        </div>

        {/* Right: Pinned Feedback Threads */}
        <aside className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0C0C0E] p-4 flex flex-col gap-4 max-h-[680px]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-[#C6F24E]" />
              Feedback Threads ({data.comments.length})
            </h2>
            <span className="text-[10px] font-mono-data text-[#8C8C95] flex items-center gap-1">
              <Shield className="w-3 h-3" /> Plain text only
            </span>
          </div>

          {data.link.role === 'comment' ? (
            <form onSubmit={(e) => void submitComment(e)} className="space-y-2.5 text-xs border-b border-white/10 pb-4">
              <div className="text-[11px] text-[#C6F24E]">
                Pinned to: <strong>{targetLabel}</strong> ({targetType})
              </div>
              <input
                type="text"
                required
                minLength={2}
                maxLength={50}
                placeholder="Your name (self-declared, no account needed)"
                aria-label="Reviewer display name"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#131316] px-3 py-1.5"
              />
              <select
                aria-label="Feedback target section"
                value={`${targetType}:${targetId}`}
                onChange={(e) => {
                  const [tt, tid] = e.target.value.split(':');
                  setTargetType((tt as 'section' | 'general') || 'section');
                  setTargetId(tid || 'overview');
                  setTargetLabel(tid || 'Overview');
                }}
                className="w-full rounded-lg border border-white/15 bg-[#131316] px-2.5 py-1.5"
              >
                <option value="section:overview">Section: Overview</option>
                <option value="section:projects">Section: Projects</option>
                <option value="section:activities">Section: Activities</option>
                <option value="section:experience">Section: Experience</option>
                {targetType === 'item' && (
                  <option value={`item:${targetId}`}>3D Node: {targetLabel}</option>
                )}
              </select>
              <textarea
                required
                minLength={3}
                maxLength={600}
                rows={3}
                placeholder="Write concise, constructive feedback (plain text only)..."
                aria-label="Feedback comment"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#131316] p-2.5 resize-none"
              />
              <button
                type="submit"
                disabled={posting}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#C6F24E] text-[#09090B] font-semibold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {posting ? 'Posting...' : 'Post Comment'}
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-white/10 bg-[#131316] p-2.5 text-[11px] text-[#8C8C95]">
              View-only link — commenting is disabled for this token.
            </div>
          )}

          <div className="overflow-y-auto space-y-2.5 flex-1 text-xs">
            {data.comments.length === 0 ? (
              <p className="text-[#8C8C95]">Click any 3D object or pick a section to start a thread.</p>
            ) : (
              data.comments.map((cm) => (
                <div
                  key={cm.id}
                  className={`rounded-xl border p-3 space-y-1 ${
                    cm.resolved
                      ? 'border-white/10 bg-[#131316]/50 opacity-65'
                      : 'border-white/15 bg-[#131316]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {cm.authorName}
                      {cm.authorRole === 'owner' && (
                        <span className="ml-1.5 text-[10px] font-mono-data text-[#C6F24E]">[Owner]</span>
                      )}
                    </span>
                    {cm.resolved && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Resolved
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono-data text-[#8C8C95]">
                    {cm.targetLabel || cm.targetId}
                  </div>
                  <p className="text-[#E4E4E7] break-words">{cm.body}</p>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function ReviewPage({ token }: { token: string }) {
  return (
    <ToastProvider>
      <ReviewWorkspace token={token} />
    </ToastProvider>
  );
}
