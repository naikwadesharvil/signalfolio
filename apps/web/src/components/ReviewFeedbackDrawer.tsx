import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Link2, MessageSquare, Sparkles, Trash2 } from 'lucide-react';
import { useToast } from '@signalfolio/ui';
import { useChannel } from '../lib/realtime.js';

interface ReviewLinkRow {
  id: string;
  label: string;
  role: 'view' | 'comment';
  tokenPreview: string;
  expiresAt: string;
  revokedAt: string | null;
}

interface ReviewCommentRow {
  id: string;
  authorName: string;
  authorRole: string;
  targetType: string;
  targetId: string;
  targetLabel: string;
  body: string;
  resolved: boolean;
  readByOwner: boolean;
  createdAt: string;
}

export function ReviewFeedbackDrawer({
  portfolioId,
  userId,
}: {
  portfolioId: string;
  userId?: string;
}) {
  const { pushToast } = useToast();
  const [links, setLinks] = useState<ReviewLinkRow[]>([]);
  const [comments, setComments] = useState<ReviewCommentRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [label, setLabel] = useState('Mentor Feedback');
  const [role, setRole] = useState<'view' | 'comment'>('comment');
  const [latestUrl, setLatestUrl] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [summaryResult, setSummaryResult] = useState<{
    summary: string;
    actions: Array<{ target: string; count: number; digest: string }>;
    provider: string;
  } | null>(null);

  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch(`/api/portfolios/${portfolioId}/review-links`, {
        credentials: 'include',
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        reviewLinks: ReviewLinkRow[];
        comments: ReviewCommentRow[];
        unreadCount: number;
      };
      setLinks(json.reviewLinks);
      setComments(json.comments);
      setUnreadCount(json.unreadCount);
    } catch {
      // ignore load issues cleanly
    }
  }, [portfolioId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useChannel(
    userId ? [`user:${userId}`] : [],
    (env) => {
      if (env.data['portfolioId'] !== portfolioId) return;
      if (env.type === 'comment.added') {
        const cm = env.data['comment'] as ReviewCommentRow | undefined;
        if (cm) {
          setComments((prev) => (prev.some((c) => c.id === cm.id) ? prev : [cm, ...prev]));
          if (cm.authorRole === 'reviewer') setUnreadCount((n) => n + 1);
        }
      } else if (env.type === 'comment.resolved') {
        const cid = String(env.data['commentId'] ?? '');
        const resolved = Boolean(env.data['resolved']);
        setComments((prev) => prev.map((c) => (c.id === cid ? { ...c, resolved } : c)));
      }
    },
    Boolean(userId),
  );

  async function createLink(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/portfolios/${portfolioId}/review-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ label, role, expiresDays: 14 }),
    });
    const json = (await res.json()) as { reviewPath?: string; reviewLink?: ReviewLinkRow };
    if (res.ok && json.reviewPath && json.reviewLink) {
      const fullUrl = `${window.location.origin}${json.reviewPath}`;
      setLatestUrl(fullUrl);
      setLinks((prev) => [json.reviewLink!, ...prev]);
      navigator.clipboard?.writeText(fullUrl).catch(() => {});
      pushToast({ title: 'Review link created & copied', tone: 'ok' });
    }
  }

  async function revokeLink(id: string) {
    const res = await fetch(`/api/review-links/${id}/revoke`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      setLinks((prev) =>
        prev.map((l) => (l.id === id ? { ...l, revokedAt: new Date().toISOString() } : l)),
      );
      pushToast({ title: 'Review link revoked', tone: 'info' });
    }
  }

  async function toggleResolve(cm: ReviewCommentRow) {
    const res = await fetch(`/api/review-comments/${cm.id}/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ resolved: !cm.resolved }),
    });
    if (res.ok) {
      setComments((prev) =>
        prev.map((c) => (c.id === cm.id ? { ...c, resolved: !cm.resolved, readByOwner: true } : c)),
      );
    }
  }

  async function postOwnerReply() {
    if (!replyText.trim()) return;
    const res = await fetch(`/api/portfolios/${portfolioId}/review-comments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        targetType: 'general',
        targetId: 'overview',
        targetLabel: 'Owner Reply',
        body: replyText.trim(),
      }),
    });
    if (res.ok) {
      setReplyText('');
      void loadThreads();
    } else {
      pushToast({ title: 'Create a review link first to reply in threads', tone: 'info' });
    }
  }

  async function summarizeFeedback() {
    const res = await fetch(`/api/portfolios/${portfolioId}/review-summary`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      setSummaryResult(await res.json());
    }
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5 text-[var(--signal)]" />
          Live Review ({unreadCount} unread)
        </span>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setUnreadCount(0);
              fetch(`/api/portfolios/${portfolioId}/review-comments/mark-read`, {
                method: 'POST',
                credentials: 'include',
              }).catch(() => {});
            }}
            className="text-[10px] text-[var(--signal)] hover:underline"
          >
            Mark all read
          </button>
        )}
      </div>

      <form onSubmit={(e) => void createLink(e)} className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
        <div className="font-medium">Create Live Review Link</div>
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Reviewer label (e.g. Career Coach)"
          className="w-full rounded border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1"
        />
        <div className="flex gap-1.5">
          <select
            aria-label="Review link permission"
            value={role}
            onChange={(e) => setRole(e.target.value as 'view' | 'comment')}
            className="flex-1 rounded border border-[var(--border)] bg-[var(--surface-1)] px-2 py-1"
          >
            <option value="comment">View &amp; Comment</option>
            <option value="view">View Only</option>
          </select>
          <button
            type="submit"
            className="px-2.5 py-1 rounded font-semibold"
            style={{ backgroundColor: 'var(--signal)', color: 'var(--signal-ink)' }}
          >
            <Link2 className="w-3 h-3 inline mr-1" />
            Create
          </button>
        </div>
        {latestUrl && (
          <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono-data text-[var(--signal)] pt-1">
            <span className="truncate">{latestUrl}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(latestUrl).catch(() => {});
                pushToast({ title: 'Copied review URL', tone: 'ok' });
              }}
              aria-label="Copy review link URL"
            >
              <Copy className="w-3 h-3" />
            </button>
          </div>
        )}
      </form>

      {links.length > 0 && (
        <div className="space-y-1">
          {links.slice(0, 4).map((l) => (
            <div
              key={l.id}
              className="flex items-center justify-between rounded border border-[var(--border)] px-2 py-1 text-[11px]"
            >
              <span className="truncate">
                {l.label} · {l.role} {l.revokedAt ? '(revoked)' : ''}
              </span>
              {!l.revokedAt && (
                <button
                  type="button"
                  onClick={() => void revokeLink(l.id)}
                  aria-label={`Revoke ${l.label}`}
                  className="text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {comments.length > 0 && (
        <div className="space-y-2 border-t border-[var(--border)] pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Threads ({comments.length})</span>
            <button
              type="button"
              onClick={() => void summarizeFeedback()}
              className="inline-flex items-center gap-1 text-[10px] text-[var(--signal)] hover:underline"
            >
              <Sparkles className="w-3 h-3" /> Summarize open
            </button>
          </div>

          {summaryResult && (
            <div className="rounded-lg border border-[var(--signal)]/40 bg-[var(--surface-2)] p-2 space-y-1">
              <div className="font-medium">{summaryResult.summary}</div>
              {summaryResult.actions.map((a) => (
                <div key={a.target} className="text-[11px] text-[var(--text-muted)]">
                  • <strong>{a.target}:</strong> {a.digest}
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {comments.map((cm) => (
              <div
                key={cm.id}
                className={`rounded-lg border p-2 space-y-1 ${
                  cm.resolved ? 'border-[var(--border)] opacity-60' : 'border-[var(--border-strong)] bg-[var(--surface-2)]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    {cm.authorName}
                    {cm.authorRole === 'owner' ? ' (You)' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void toggleResolve(cm)}
                    className="inline-flex items-center gap-1 text-[10px] text-emerald-300"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {cm.resolved ? 'Reopen' : 'Resolve'}
                  </button>
                </div>
                <div className="text-[10px] font-mono-data text-[var(--text-muted)]">
                  {cm.targetLabel || cm.targetId}
                </div>
                <div>{cm.body}</div>
              </div>
            ))}
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="Reply to thread..."
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className="flex-1 rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1"
            />
            <button
              type="button"
              onClick={() => void postOwnerReply()}
              className="px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--surface-1)]"
            >
              Reply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
