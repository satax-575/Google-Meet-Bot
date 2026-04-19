'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Video,
  Plus,
  LogOut,
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  Radio,
  AlertCircle,
  Bot,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

interface Session {
  id: string;
  meet_url: string;
  bot_name: string;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  duration: number | null;
  created_at: string;
  error_message?: string | null;
}

// ─── Status helpers ───────────────────────────────────────────────────────────

const STATUS_META: Record<string, { label: string; color: string; bg: string; pulse: boolean }> = {
  pending:    { label: 'Queued',      color: 'text-slate-500',  bg: 'bg-slate-100',   pulse: false },
  joining:    { label: 'Joining…',    color: 'text-amber-600',  bg: 'bg-amber-100',   pulse: true  },
  waiting:    { label: 'Waiting…',    color: 'text-amber-600',  bg: 'bg-amber-100',   pulse: true  },
  recording:  { label: 'Recording',   color: 'text-red-600',    bg: 'bg-red-100',     pulse: true  },
  processing: { label: 'Processing',  color: 'text-violet-600', bg: 'bg-violet-100',  pulse: true  },
  completed:  { label: 'Completed',   color: 'text-emerald-600',bg: 'bg-emerald-100', pulse: false },
  failed:     { label: 'Failed',      color: 'text-red-600',    bg: 'bg-red-100',     pulse: false },
  interrupted:{ label: 'Stopped',     color: 'text-orange-600', bg: 'bg-orange-100',  pulse: false },
};

const ACTIVE_STATUSES = ['pending', 'joining', 'waiting', 'recording', 'processing'];

function getStatusMeta(s: string) {
  return STATUS_META[s] ?? { label: s, color: 'text-gray-500', bg: 'bg-gray-100', pulse: false };
}

function StatusBadge({ status }: { status: string }) {
  const meta = getStatusMeta(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${meta.color} ${meta.bg}`}
    >
      {meta.pulse ? (
        <span className="relative flex h-2 w-2">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${status === 'recording' ? 'bg-red-500' : 'bg-amber-500'}`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${status === 'recording' ? 'bg-red-500' : 'bg-amber-500'}`} />
        </span>
      ) : status === 'completed' ? (
        <CheckCircle className="h-3 w-3" />
      ) : (status === 'failed' || status === 'interrupted') ? (
        <XCircle className="h-3 w-3" />
      ) : (
        <Clock className="h-3 w-3" />
      )}
      {meta.label}
    </span>
  );
}

// ─── Live Bot Activity Banner ─────────────────────────────────────────────────

function LiveBotBanner({ sessions, onViewSession }: {
  sessions: Session[];
  onViewSession: (id: string) => void;
}) {
  const active = sessions.filter((s) => ACTIVE_STATUSES.includes(s.status));
  if (active.length === 0) return null;

  const primary = active[0];
  const isRecording = primary.status === 'recording';
  const isJoining   = primary.status === 'joining' || primary.status === 'waiting';

  return (
    <div
      className={`relative overflow-hidden rounded-xl border-2 p-4 mb-6 cursor-pointer transition-all hover:shadow-lg ${
        isRecording
          ? 'border-red-400 bg-gradient-to-r from-red-50 to-rose-50'
          : isJoining
          ? 'border-amber-400 bg-gradient-to-r from-amber-50 to-yellow-50'
          : 'border-violet-400 bg-gradient-to-r from-violet-50 to-purple-50'
      }`}
      onClick={() => onViewSession(primary.id)}
    >
      {/* Animated glow strip */}
      <div
        className={`absolute top-0 left-0 right-0 h-1 ${
          isRecording ? 'bg-red-500' : isJoining ? 'bg-amber-500' : 'bg-violet-500'
        } animate-pulse`}
      />

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {/* Pulsing bot icon */}
          <div
            className={`relative flex items-center justify-center w-12 h-12 rounded-full ${
              isRecording ? 'bg-red-100' : isJoining ? 'bg-amber-100' : 'bg-violet-100'
            }`}
          >
            <span
              className={`absolute inset-0 rounded-full animate-ping opacity-30 ${
                isRecording ? 'bg-red-400' : isJoining ? 'bg-amber-400' : 'bg-violet-400'
              }`}
            />
            <Bot
              className={`h-6 w-6 ${
                isRecording ? 'text-red-600' : isJoining ? 'text-amber-600' : 'text-violet-600'
              }`}
            />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <p className="font-bold text-gray-900">
                {isRecording
                  ? '🔴 Bot is LIVE in your meeting!'
                  : isJoining
                  ? '⏳ Bot is joining the meeting…'
                  : '⚙️ Processing your meeting…'}
              </p>
              {active.length > 1 && (
                <span className="text-xs text-gray-500">+{active.length - 1} more</span>
              )}
            </div>
            <p className="text-sm text-gray-600 mt-0.5">
              {primary.bot_name} •{' '}
              <span className="font-mono text-xs">{primary.meet_url.replace('https://meet.google.com/', '')}</span>
            </p>
            {isJoining && (
              <p className="text-xs text-amber-700 mt-1">
                Check your Google Meet — approve the bot if prompted.
              </p>
            )}
          </div>
        </div>

        <div className="text-right flex-shrink-0">
          <StatusBadge status={primary.status} />
          <p className="text-xs text-gray-500 mt-1.5">
            Started {formatDistanceToNow(new Date(primary.created_at), { addSuffix: true })}
          </p>
          <p
            className={`text-xs font-semibold mt-1 ${
              isRecording ? 'text-red-600' : isJoining ? 'text-amber-600' : 'text-violet-600'
            }`}
          >
            Click to view →
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user, loading: authLoading, signOut } = useAuth();
  const router = useRouter();
  const [sessions, setSessions]       = useState<Session[]>([]);
  const [loading, setLoading]         = useState(true);
  const [showModal, setShowModal]     = useState(false);
  const [creating, setCreating]       = useState(false);
  const [formData, setFormData]       = useState({ meetUrl: '', botName: 'Meeting Bot' });
  const [formError, setFormError]     = useState('');
  const [connected, setConnected]     = useState(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user) return;
    loadSessions();

    // Poll every 5 s when there are active sessions, else every 30 s
    const tick = async () => {
      const hasActive = sessions.some((s) => ACTIVE_STATUSES.includes(s.status));
      if (hasActive || true) await loadSessions(true);
    };
    pollRef.current = setInterval(tick, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const loadSessions = async (silent = false) => {
    try {
      const data = await api.getSessions();
      if (data && Array.isArray(data.sessions)) setSessions(data.sessions);
      setConnected(true);
    } catch {
      setConnected(false);
      if (!silent) setSessions([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreating(true);
    try {
      const result = await api.createSession({ meetUrl: formData.meetUrl, botName: formData.botName });
      setShowModal(false);
      setFormData({ meetUrl: '', botName: 'Meeting Bot' });
      await loadSessions();
      router.push(`/dashboard/sessions/${result.sessionId}`);
    } catch (err: any) {
      setFormError(err.message || 'Failed to create session');
    } finally {
      setCreating(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* ── Header ── */}
      <header className="bg-white border-b sticky top-0 z-10 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center">
              <Video className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-900 leading-none">Meeting Intelligence</h1>
              <p className="text-xs text-gray-500 mt-0.5">{user?.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Connection status */}
            <div className={`hidden sm:flex items-center gap-1.5 text-xs font-medium ${connected ? 'text-emerald-600' : 'text-red-500'}`}>
              {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {connected ? 'Connected' : 'Reconnecting…'}
            </div>

            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm"
            >
              <Plus className="h-4 w-4" />
              New Session
            </button>

            <button
              onClick={signOut}
              className="flex items-center gap-2 px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors text-sm"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Body ── */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">

        {/* Live bot activity banner */}
        <LiveBotBanner sessions={sessions} onViewSession={(id) => router.push(`/dashboard/sessions/${id}`)} />

        {/* Sessions list header */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Your Sessions</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {sessions.length === 0 ? 'No sessions yet' : `${sessions.length} session${sessions.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <button
            onClick={() => loadSessions(true)}
            className="text-xs text-blue-600 hover:underline font-medium"
          >
            Refresh
          </button>
        </div>

        {sessions.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
            <div className="w-16 h-16 rounded-full bg-blue-50 flex items-center justify-center mx-auto mb-4">
              <Bot className="h-8 w-8 text-blue-500" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No sessions yet</h3>
            <p className="text-gray-500 text-sm mb-6">Create a session to send the bot to a Google Meet</p>
            <button
              onClick={() => setShowModal(true)}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm"
            >
              <Plus className="h-4 w-4" />
              Create First Session
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => {
              const meta = getStatusMeta(session.status);
              const isActive = ACTIVE_STATUSES.includes(session.status);
              return (
                <div
                  key={session.id}
                  onClick={() => router.push(`/dashboard/sessions/${session.id}`)}
                  className={`bg-white rounded-xl border transition-all cursor-pointer hover:shadow-md hover:border-blue-300 ${
                    isActive ? 'border-blue-200 shadow-sm' : 'border-gray-200'
                  }`}
                >
                  <div className="p-5 flex items-center justify-between gap-4">
                    {/* Left: icon + info */}
                    <div className="flex items-center gap-4 min-w-0">
                      <div
                        className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${
                          session.status === 'recording'
                            ? 'bg-red-100'
                            : isActive
                            ? 'bg-amber-100'
                            : session.status === 'completed'
                            ? 'bg-emerald-100'
                            : 'bg-gray-100'
                        }`}
                      >
                        {session.status === 'recording' ? (
                          <Radio className="h-5 w-5 text-red-600" />
                        ) : isActive ? (
                          <Loader2 className="h-5 w-5 text-amber-600 animate-spin" />
                        ) : session.status === 'completed' ? (
                          <CheckCircle className="h-5 w-5 text-emerald-600" />
                        ) : session.status === 'failed' ? (
                          <AlertCircle className="h-5 w-5 text-red-500" />
                        ) : (
                          <Video className="h-5 w-5 text-gray-400" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-gray-900 text-sm">{session.bot_name}</p>
                          <StatusBadge status={session.status} />
                        </div>
                        <p className="text-xs text-gray-500 truncate mt-0.5 max-w-sm">{session.meet_url}</p>
                        {session.error_message && (
                          <p className="text-xs text-red-500 mt-1 truncate">{session.error_message}</p>
                        )}
                      </div>
                    </div>

                    {/* Right: timestamps */}
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs text-gray-400">
                        {formatDistanceToNow(new Date(session.created_at), { addSuffix: true })}
                      </p>
                      {session.duration != null && (
                        <p className="text-xs text-gray-500 mt-0.5 font-medium">
                          {Math.floor(session.duration / 60)}m {session.duration % 60}s
                        </p>
                      )}
                      <p className="text-xs font-medium text-blue-500 mt-1">View →</p>
                    </div>
                  </div>

                  {/* Bottom progress bar for active sessions */}
                  {isActive && (
                    <div className="h-1 bg-gray-100 rounded-b-xl overflow-hidden">
                      <div
                        className={`h-full animate-pulse ${
                          session.status === 'recording' ? 'bg-red-500 w-full' : 'bg-amber-400 w-2/3'
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* ── Create Session Modal ── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                <Bot className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">New Session</h3>
                <p className="text-xs text-gray-500">The bot will join Google Meet automatically</p>
              </div>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Google Meet URL <span className="text-red-500">*</span>
                </label>
                <input
                  id="meet-url-input"
                  type="url"
                  required
                  value={formData.meetUrl}
                  onChange={(e) => { setFormData({ ...formData, meetUrl: e.target.value }); setFormError(''); }}
                  placeholder="https://meet.google.com/xxx-xxxx-xxx"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 placeholder-gray-400"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Bot Name</label>
                <input
                  id="bot-name-input"
                  type="text"
                  required
                  value={formData.botName}
                  onChange={(e) => setFormData({ ...formData, botName: e.target.value })}
                  placeholder="Meeting Bot"
                  className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 placeholder-gray-400"
                />
              </div>

              {formError && (
                <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-red-700">{formError}</p>
                </div>
              )}

              {/* Workflow info */}
              <div className="bg-blue-50 rounded-lg p-3 text-xs text-blue-700 space-y-1">
                <p className="font-semibold">What happens next:</p>
                <p>1. Bot starts and joins your Google Meet</p>
                <p>2. If required, approve the bot in the meeting</p>
                <p>3. Bot records, transcribes, and summarises automatically</p>
              </div>

              <div className="flex gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => { setShowModal(false); setFormError(''); }}
                  disabled={creating}
                  className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  id="create-session-btn"
                  type="submit"
                  disabled={creating}
                  className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {creating ? (
                    <><Loader2 className="h-4 w-4 animate-spin" /> Creating…</>
                  ) : (
                    <><Bot className="h-4 w-4" /> Launch Bot</>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
