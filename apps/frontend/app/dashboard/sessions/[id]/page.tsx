'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useRouter, useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Loader2, MessageSquare, FileText, Clock, Users,
  StopCircle, Send, Sparkles, Bot, Radio, CheckCircle,
  XCircle, AlertCircle, RefreshCw,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface Session {
  id: string; meet_url: string; bot_name: string; status: string;
  started_at: string | null; ended_at: string | null; duration: number | null;
  created_at: string; error_message?: string | null;
}
interface Transcript { id: string; session_id: string; text: string; metadata: any; created_at: string; }
interface Summary {
  id: string; session_id: string; executive_summary: string;
  key_topics: any[]; action_items: any[]; decisions_made: string[];
  open_questions: string[]; created_at: string;
}
interface ChatMessage { role: 'user' | 'assistant'; content: string; }

// ─── Status helpers ───────────────────────────────────────────────────────────

const ACTIVE_STATUSES = ['pending', 'joining', 'waiting', 'recording', 'processing'];

function getStatusColor(status: string) {
  const map: Record<string, string> = {
    completed: 'text-emerald-600 bg-emerald-100',
    recording: 'text-red-600 bg-red-100',
    joining:   'text-amber-600 bg-amber-100',
    waiting:   'text-amber-600 bg-amber-100',
    processing:'text-violet-600 bg-violet-100',
    failed:    'text-red-600 bg-red-100',
    interrupted:'text-orange-600 bg-orange-100',
    pending:   'text-gray-500 bg-gray-100',
  };
  return map[status] ?? 'text-gray-500 bg-gray-100';
}

function getStatusMessage(status: string) {
  const map: Record<string, string> = {
    pending:    '⏳ Bot is queued and will start shortly…',
    joining:    '🔄 Bot is starting up and joining the meeting — check your Google Meet tab!',
    waiting:    '🔄 Bot is waiting to be admitted — approve it in Google Meet.',
    recording:  '🔴 Bot is LIVE and recording the meeting.',
    processing: '⚙️ Processing transcripts and generating AI summary…',
    completed:  '✅ Meeting completed and processed successfully.',
    failed:     '❌ Bot failed to join or record. See error below.',
    interrupted:'🛑 Session was stopped manually.',
  };
  return map[status] ?? status;
}

// ─── Live Status Banner ───────────────────────────────────────────────────────

function BotStatusBanner({ session }: { session: Session }) {
  const isActive    = ACTIVE_STATUSES.includes(session.status);
  const isRecording = session.status === 'recording';
  const isJoining   = session.status === 'joining' || session.status === 'waiting';
  const isPending   = session.status === 'pending';
  const isProcessing = session.status === 'processing';
  const isCompleted = session.status === 'completed';
  const isFailed    = session.status === 'failed' || session.status === 'interrupted';

  let borderColor = 'border-gray-200';
  let bgGradient  = 'from-gray-50 to-gray-50';
  let iconColor   = 'text-gray-400';
  let iconBg      = 'bg-gray-100';
  if (isRecording)  { borderColor = 'border-red-400';    bgGradient = 'from-red-50 to-rose-50';     iconColor = 'text-red-600';    iconBg = 'bg-red-100'; }
  if (isJoining)    { borderColor = 'border-amber-400';  bgGradient = 'from-amber-50 to-yellow-50'; iconColor = 'text-amber-600';  iconBg = 'bg-amber-100'; }
  if (isPending)    { borderColor = 'border-slate-300';  bgGradient = 'from-slate-50 to-slate-50';  iconColor = 'text-slate-400';  iconBg = 'bg-slate-100'; }
  if (isProcessing) { borderColor = 'border-violet-400'; bgGradient = 'from-violet-50 to-purple-50';iconColor = 'text-violet-600'; iconBg = 'bg-violet-100'; }
  if (isCompleted)  { borderColor = 'border-emerald-400';bgGradient = 'from-emerald-50 to-green-50';iconColor = 'text-emerald-600';iconBg = 'bg-emerald-100'; }
  if (isFailed)     { borderColor = 'border-red-300';    bgGradient = 'from-red-50 to-orange-50';   iconColor = 'text-red-500';    iconBg = 'bg-red-100'; }

  return (
    <div className={`relative overflow-hidden rounded-xl border-2 ${borderColor} bg-gradient-to-r ${bgGradient} p-4 mb-6`}>
      {/* Animated top strip for active sessions */}
      {isActive && (
        <div className={`absolute top-0 left-0 right-0 h-1 animate-pulse ${
          isRecording ? 'bg-red-500' : isJoining ? 'bg-amber-500' : 'bg-violet-500'
        }`} />
      )}

      <div className="flex items-start gap-4 mt-1">
        {/* Bot icon with pulse */}
        <div className={`relative flex-shrink-0 w-12 h-12 rounded-full ${iconBg} flex items-center justify-center`}>
          {isActive && (
            <span className={`absolute inset-0 rounded-full animate-ping opacity-25 ${
              isRecording ? 'bg-red-400' : isJoining ? 'bg-amber-400' : 'bg-violet-400'
            }`} />
          )}
          {isRecording  ? <Radio className={`h-6 w-6 ${iconColor}`} /> :
           isCompleted  ? <CheckCircle className={`h-6 w-6 ${iconColor}`} /> :
           isFailed     ? <XCircle className={`h-6 w-6 ${iconColor}`} /> :
                          <Bot className={`h-6 w-6 ${iconColor}`} />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${getStatusColor(session.status)}`}>
              {isRecording && (
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-600" />
                </span>
              )}
              {session.status}
            </span>
            {isActive && <span className="text-xs text-gray-500">Updates every 5s</span>}
          </div>

          <p className="text-sm font-medium text-gray-900 mt-1">{getStatusMessage(session.status)}</p>

          {isJoining && (
            <div className="mt-2 flex items-start gap-2 p-2.5 bg-amber-100 border border-amber-300 rounded-lg">
              <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800">
                If Google Meet shows a "Someone wants to join" notification, <strong>click Admit</strong> to let the bot in.
              </p>
            </div>
          )}

          {session.error_message && (
            <div className="mt-2 p-2.5 bg-red-100 border border-red-200 rounded-lg">
              <p className="text-xs text-red-700 font-medium">Error: {session.error_message}</p>
            </div>
          )}

          {isCompleted && (
            <p className="text-xs text-emerald-700 mt-1">
              View the transcript and AI-generated summary in the tabs below.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function SessionDetailPage() {
  const { user, loading: authLoading } = useAuth();
  const router   = useRouter();
  const params   = useParams();
  const sessionId = params.id as string;

  const [session,     setSession]     = useState<Session | null>(null);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [summary,     setSummary]     = useState<Summary | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [stopLoading, setStopLoading] = useState(false);
  const [activeTab,   setActiveTab]   = useState<'transcript' | 'summary' | 'chat'>('transcript');

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput,    setChatInput]    = useState('');
  const [chatLoading,  setChatLoading]  = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const pollRef    = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.push('/');
  }, [user, authLoading, router]);

  useEffect(() => {
    if (!user || !sessionId) return;

    loadSessionData();
    const cleanup = subscribeToUpdates();

    // Poll every 5 s for active sessions, 30 s otherwise
    pollRef.current = setInterval(() => loadSessionData(true), 5000);

    return () => {
      cleanup();
      if (pollRef.current) clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, sessionId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const loadSessionData = async (silent = false) => {
    try {
      const [sessionData, transcriptData, summaryData] = await Promise.all([
        api.getSession(sessionId),
        api.getTranscripts(sessionId, 1, 100),
        api.getSummary(sessionId).catch(() => ({ summary: null })),
      ]);
      setSession(sessionData?.session ?? null);
      setTranscripts(transcriptData?.transcripts ?? []);
      setSummary(summaryData?.summary ?? null);
    } catch (err) {
      if (!silent) { setSession(null); setTranscripts([]); setSummary(null); }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const subscribeToUpdates = () => {
    const transcriptChannel = supabase
      .channel(`transcript_chunks:${sessionId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'transcript_chunks',
        filter: `session_id=eq.${sessionId}`,
      }, (payload) => setTranscripts((prev) => [...prev, payload.new as Transcript]))
      .subscribe();

    const sessionChannel = supabase
      .channel(`sessions:${sessionId}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'sessions',
        filter: `id=eq.${sessionId}`,
      }, (payload) => setSession(payload.new as Session))
      .subscribe();

    const summaryChannel = supabase
      .channel(`summaries:${sessionId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'summaries',
        filter: `session_id=eq.${sessionId}`,
      }, (payload) => setSummary(payload.new as Summary))
      .subscribe();

    return () => {
      supabase.removeChannel(transcriptChannel);
      supabase.removeChannel(sessionChannel);
      supabase.removeChannel(summaryChannel);
    };
  };

  const handleStop = async () => {
    setStopLoading(true);
    try {
      await api.stopSession(sessionId);
      setSession((prev) => prev ? { ...prev, status: 'interrupted' } : null);
      await loadSessionData(true);
      setActiveTab('summary');
    } catch (err: any) {
      alert(err.message || 'Failed to stop session');
    } finally {
      setStopLoading(false);
    }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatLoading) return;
    const msg = chatInput.trim();
    setChatInput('');
    setChatMessages((prev) => [...prev, { role: 'user', content: msg }]);
    setChatLoading(true);
    try {
      const res = await api.chat(sessionId, msg, chatMessages);
      setChatMessages((prev) => [...prev, { role: 'assistant', content: res.answer }]);
    } catch (err: any) {
      setChatMessages((prev) => prev.slice(0, -1));
      alert(err.message || 'Chat failed');
    } finally {
      setChatLoading(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loader2 className="h-12 w-12 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <h2 className="text-xl font-bold text-gray-900 mb-3">Session not found</h2>
          <button onClick={() => router.push('/dashboard')} className="text-blue-600 hover:underline text-sm">
            ← Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const isActive = ACTIVE_STATUSES.includes(session.status);
  const canStop  = ['recording', 'joining', 'waiting', 'pending'].includes(session.status);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b sticky top-0 z-10 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push('/dashboard')} className="p-1.5 hover:bg-gray-100 rounded-lg">
              <ArrowLeft className="h-5 w-5 text-gray-600" />
            </button>
            <div>
              <h1 className="text-base font-bold text-gray-900">{session.bot_name}</h1>
              <p className="text-xs text-gray-500">
                {formatDistanceToNow(new Date(session.created_at), { addSuffix: true })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isActive && (
              <button
                onClick={() => loadSessionData(true)}
                className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-500"
                title="Refresh status"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            {canStop && (
              <button
                onClick={handleStop}
                disabled={stopLoading}
                className="flex items-center gap-1.5 px-3 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium disabled:opacity-60"
              >
                {stopLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <StopCircle className="h-3.5 w-3.5" />}
                {stopLoading ? 'Stopping…' : 'Stop Session'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Live Bot Status Banner ── */}
        <BotStatusBanner session={session} />

        {/* ── Stats bar ── */}
        <div className="grid grid-cols-3 gap-4 mb-6">
          {[
            {
              icon: <Clock className="h-4 w-4 text-gray-400" />,
              label: 'Duration',
              value: session.duration
                ? `${Math.floor(session.duration / 60)}m ${session.duration % 60}s`
                : isActive ? 'Live…' : '—',
            },
            {
              icon: <FileText className="h-4 w-4 text-gray-400" />,
              label: 'Transcript chunks',
              value: transcripts.length > 0 ? String(transcripts.length) : isActive ? 'Capturing…' : '0',
            },
            {
              icon: <Users className="h-4 w-4 text-gray-400" />,
              label: 'AI Summary',
              value: summary ? 'Ready ✅' : isActive ? 'Pending…' : 'Not available',
            },
          ].map(({ icon, label, value }) => (
            <div key={label} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center gap-3">
              {icon}
              <div>
                <p className="text-xs text-gray-500">{label}</p>
                <p className="text-sm font-semibold text-gray-900">{value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* ── Tabs ── */}
        <div className="bg-white rounded-t-xl border border-gray-200 border-b-0">
          <div className="flex border-b border-gray-200 px-1">
            {([
              { id: 'transcript', label: 'Transcript', icon: <FileText className="h-4 w-4" /> },
              { id: 'summary',    label: 'AI Summary', icon: <Sparkles className="h-4 w-4" /> },
              { id: 'chat',       label: 'Chat',        icon: <MessageSquare className="h-4 w-4" /> },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-3.5 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.icon}{tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Tab Content ── */}
        <div className="bg-white rounded-b-xl border border-t-0 border-gray-200">

          {/* Transcript tab */}
          {activeTab === 'transcript' && (
            <div className="p-6">
              {transcripts.length === 0 ? (
                <div className="text-center py-16">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-600 font-medium">No transcript yet</p>
                  <p className="text-sm text-gray-400 mt-1">
                    {isActive ? 'Transcript will appear here once the bot starts recording' : 'No transcript was generated for this session'}
                  </p>
                  {isActive && <Loader2 className="h-6 w-6 animate-spin text-blue-400 mx-auto mt-4" />}
                </div>
              ) : (
                <div className="space-y-4 max-h-[600px] overflow-y-auto pr-2">
                  {transcripts.map((t, i) => (
                    <div key={t.id} className="border-l-4 border-blue-300 pl-4 py-2 hover:bg-gray-50 rounded-r-lg">
                      <p className="text-xs text-gray-400 mb-1">
                        Chunk {i + 1} • {new Date(t.created_at).toLocaleTimeString()}
                        {t.metadata?.startTime != null && ` • ${Math.floor(t.metadata.startTime)}s`}
                      </p>
                      <p className="text-gray-900 text-sm leading-relaxed">{t.text}</p>
                    </div>
                  ))}
                  {isActive && (
                    <div className="flex items-center gap-2 text-xs text-blue-500 py-2">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
                      </span>
                      Live — new chunks will appear automatically
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Summary tab */}
          {activeTab === 'summary' && (
            <div className="p-6">
              {!summary ? (
                <div className="text-center py-16">
                  <Sparkles className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-600 font-medium">No summary yet</p>
                  <p className="text-sm text-gray-400 mt-1">
                    {isActive
                      ? 'AI summary will be generated after the session ends'
                      : 'No AI summary was generated for this session'}
                  </p>
                  {(session.status === 'processing') && (
                    <div className="mt-4 flex items-center justify-center gap-2 text-violet-600 text-sm">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      AI is generating summary…
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-blue-50 rounded-xl p-5 border border-blue-100">
                    <h3 className="text-sm font-bold text-blue-800 uppercase tracking-wide mb-2">Executive Summary</h3>
                    <p className="text-gray-900 leading-relaxed">{summary.executive_summary}</p>
                  </div>

                  {summary.key_topics?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-3">Key Topics</h3>
                      <div className="flex flex-wrap gap-2">
                        {summary.key_topics.map((t: any, i) => (
                          <span key={i} className="px-3 py-1.5 bg-indigo-50 text-indigo-700 rounded-full text-sm font-medium border border-indigo-100">
                            {typeof t === 'string' ? t : t.topic ?? JSON.stringify(t)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {summary.action_items?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-3">Action Items</h3>
                      <ul className="space-y-2">
                        {summary.action_items.map((item: any, i) => (
                          <li key={i} className="flex items-start gap-3 p-3 bg-green-50 rounded-lg border border-green-100">
                            <CheckCircle className="h-4 w-4 text-green-500 flex-shrink-0 mt-0.5" />
                            <div>
                              <p className="text-sm text-gray-900">{item.text ?? item.task ?? item}</p>
                              {item.assignee && <p className="text-xs text-gray-500 mt-0.5">Owner: {item.assignee}</p>}
                              {item.priority && <span className={`text-xs font-medium mt-1 inline-block px-1.5 py-0.5 rounded ${item.priority === 'high' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}>{item.priority}</span>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {summary.decisions_made?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide mb-3">Decisions Made</h3>
                      <ul className="space-y-1.5">
                        {summary.decisions_made.map((d: string, i) => (
                          <li key={i} className="flex items-start gap-2 text-sm text-gray-900">
                            <span className="text-blue-500 font-bold mt-0.5">•</span>{d}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Chat tab */}
          {activeTab === 'chat' && (
            <div className="flex flex-col" style={{ height: '600px' }}>
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {chatMessages.length === 0 ? (
                  <div className="text-center py-16">
                    <MessageSquare className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                    <p className="text-gray-600 font-medium">Ask about your meeting</p>
                    <p className="text-sm text-gray-400 mt-1">
                      {transcripts.length === 0
                        ? 'Chat will be available once transcripts are generated'
                        : 'Ask questions about what was discussed, action items, decisions, etc.'}
                    </p>
                  </div>
                ) : (
                  chatMessages.map((m, i) => (
                    <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-900'
                      }`}>
                        {m.content}
                      </div>
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-gray-100 rounded-2xl px-4 py-3">
                      <Loader2 className="h-4 w-4 animate-spin text-gray-500" />
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleChat} className="p-4 border-t border-gray-200 flex gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={transcripts.length === 0 ? 'Waiting for transcripts…' : 'Ask about the meeting…'}
                  disabled={chatLoading || transcripts.length === 0}
                  className="flex-1 px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-100 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim() || transcripts.length === 0}
                  className="p-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Send className="h-5 w-5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
