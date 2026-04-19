'use client';

import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useRef } from 'react';
import {
  Video, Sparkles, MessageSquare, FileText, Bot,
  Radio, Loader2, Users, Eye, TrendingUp, CheckCircle,
} from 'lucide-react';

interface ActiveSession {
  id: string;
  bot_name: string;
  meet_url: string;
  status: string;
}

interface VisitorStats {
  visits24h: number;
  uniqueVisitors7Days: number;
  visits30Days: number;
}

// ─── Bot Status Live Indicator ──────────────────────────────────────────────

function BotLiveIndicator({ sessions, onView }: { sessions: ActiveSession[]; onView: () => void }) {
  const active = sessions.filter((s) =>
    ['joining', 'waiting', 'recording', 'processing'].includes(s.status)
  );
  if (active.length === 0) return null;

  const primary = active[0];
  const isRecording = primary.status === 'recording';
  const isJoining   = primary.status === 'joining' || primary.status === 'waiting';

  return (
    <div
      onClick={onView}
      className="fixed bottom-6 right-6 z-50 cursor-pointer max-w-sm w-full sm:w-auto"
    >
      <div
        className={`relative overflow-hidden rounded-2xl border-2 shadow-2xl p-4 transition-all hover:scale-105 ${
          isRecording
            ? 'border-red-400 bg-gradient-to-r from-red-950/90 to-rose-900/90 backdrop-blur-md'
            : isJoining
            ? 'border-amber-400 bg-gradient-to-r from-amber-950/90 to-yellow-900/90 backdrop-blur-md'
            : 'border-violet-400 bg-gradient-to-r from-violet-950/90 to-purple-900/90 backdrop-blur-md'
        }`}
      >
        {/* Animated top strip */}
        <div
          className={`absolute top-0 left-0 right-0 h-0.5 animate-pulse ${
            isRecording ? 'bg-red-400' : isJoining ? 'bg-amber-400' : 'bg-violet-400'
          }`}
        />

        <div className="flex items-center gap-3">
          {/* Pulsing icon */}
          <div
            className={`relative flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${
              isRecording ? 'bg-red-800/60' : isJoining ? 'bg-amber-800/60' : 'bg-violet-800/60'
            }`}
          >
            <span
              className={`absolute inset-0 rounded-full animate-ping opacity-40 ${
                isRecording ? 'bg-red-400' : isJoining ? 'bg-amber-400' : 'bg-violet-400'
              }`}
            />
            {isRecording ? (
              <Radio className="h-5 w-5 text-red-300" />
            ) : (
              <Bot className={`h-5 w-5 ${isJoining ? 'text-amber-300' : 'text-violet-300'}`} />
            )}
          </div>

          <div className="min-w-0">
            <p className="text-white font-bold text-sm leading-tight">
              {isRecording ? '🔴 Bot is LIVE in meeting' : isJoining ? '⏳ Bot joining meeting…' : '⚙️ Processing meeting…'}
            </p>
            <p className="text-white/60 text-xs truncate mt-0.5">
              {primary.bot_name} · {primary.meet_url.replace('https://meet.google.com/', '')}
            </p>
            <p className={`text-xs font-semibold mt-1 ${isRecording ? 'text-red-300' : isJoining ? 'text-amber-300' : 'text-violet-300'}`}>
              Click to view →
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Visitor Stats Badge ─────────────────────────────────────────────────────

function VisitorBadge({ stats }: { stats: VisitorStats | null }) {
  if (!stats) return null;
  return (
    <div className="flex items-center gap-4 text-sm text-slate-400 mt-4 flex-wrap justify-center">
      <span className="flex items-center gap-1.5">
        <Eye className="h-3.5 w-3.5 text-blue-400" />
        <span className="text-white font-medium">{stats.visits24h.toLocaleString()}</span> visits today
      </span>
      <span className="flex items-center gap-1.5">
        <Users className="h-3.5 w-3.5 text-emerald-400" />
        <span className="text-white font-medium">{stats.uniqueVisitors7Days.toLocaleString()}</span> this week
      </span>
      <span className="flex items-center gap-1.5">
        <TrendingUp className="h-3.5 w-3.5 text-violet-400" />
        <span className="text-white font-medium">{stats.visits30Days.toLocaleString()}</span> this month
      </span>
    </div>
  );
}

// ─── Feature Card ─────────────────────────────────────────────────────────────

function FeatureCard({
  icon, title, description, color,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
}) {
  return (
    <div className="group relative bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1">
      <div className={`w-12 h-12 rounded-xl ${color} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
        {icon}
      </div>
      <h3 className="text-white font-semibold text-lg mb-2">{title}</h3>
      <p className="text-slate-400 text-sm leading-relaxed">{description}</p>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function HomePage() {
  const { user, loading, signInWithGoogle } = useAuth();
  const router = useRouter();
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [stats, setStats] = useState<VisitorStats | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const trackedRef = useRef(false);

  // Track this page visit once per load
  useEffect(() => {
    if (trackedRef.current) return;
    trackedRef.current = true;

    // Generate a simple browser fingerprint (session-stable, not persistent)
    const fingerprint = [
      navigator.language,
      screen.width,
      screen.height,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    ].join('|');

    api.trackVisit({
      page: '/',
      referrer: document.referrer || undefined,
      fingerprint: btoa(fingerprint).substring(0, 32),
    });
  }, []);

  // Fetch active sessions for logged-in users
  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        const data = await api.getSessions();
        setActiveSessions(data?.sessions ?? []);
      } catch { /* ignore */ }
    };
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [user]);

  // Fetch visitor stats for logged-in users
  useEffect(() => {
    if (!user) return;
    api.getAnalyticsStats().then(setStats).catch(() => {});
  }, [user]);

  // Redirect to dashboard once authenticated
  useEffect(() => {
    if (!loading && user) router.push('/dashboard');
  }, [user, loading, router]);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950">
        <Loader2 className="h-10 w-10 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* ── Background glow ── */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-blue-600/20 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -left-40 w-96 h-96 bg-violet-600/15 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/3 w-80 h-80 bg-indigo-600/10 rounded-full blur-3xl" />
      </div>

      {/* ── Header ── */}
      <header className="relative border-b border-white/10 bg-slate-950/80 backdrop-blur-xl sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg">
              <Video className="h-5 w-5 text-white" />
            </div>
            <span className="text-lg font-bold text-white tracking-tight">Meeting Intelligence</span>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <button
                onClick={() => router.push('/dashboard')}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium text-sm transition-colors"
              >
                <Bot className="h-4 w-4" /> Dashboard
              </button>
            ) : (
              <button
                id="sign-in-btn"
                onClick={handleSignIn}
                disabled={signingIn}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white rounded-xl font-medium text-sm transition-colors"
              >
                {signingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ── Hero ── */}
      <main className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-sm font-medium mb-8">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
          </span>
          AI-Powered · Real-time · Production Ready
        </div>

        <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold text-white mb-6 leading-tight tracking-tight">
          Your AI Meeting{' '}
          <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-indigo-400 bg-clip-text text-transparent">
            Intelligence Bot
          </span>
        </h1>

        <p className="text-xl text-slate-400 max-w-2xl mx-auto mb-10 leading-relaxed">
          Automatically joins Google Meet, records conversations in real-time, and generates
          AI-powered summaries, action items, and searchable transcripts.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-8">
          <button
            onClick={user ? () => router.push('/dashboard') : handleSignIn}
            disabled={signingIn}
            className="flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white rounded-2xl font-semibold text-lg shadow-2xl shadow-blue-900/50 transition-all hover:scale-105 disabled:opacity-60"
          >
            {signingIn ? <Loader2 className="h-5 w-5 animate-spin" /> : <Bot className="h-5 w-5" />}
            {user ? 'Go to Dashboard' : 'Get Started Free'}
          </button>

          <div className="flex items-center gap-2 text-slate-400 text-sm">
            <CheckCircle className="h-4 w-4 text-emerald-400" />
            No credit card required
          </div>
        </div>

        {/* Visitor stats — only visible to logged-in users */}
        {user && <VisitorBadge stats={stats} />}

        {/* ── Feature Grid ── */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-20 text-left">
          <FeatureCard
            icon={<Bot className="h-6 w-6 text-blue-300" />}
            title="Automatic Bot Join"
            description="Bot autonomously joins your Google Meet sessions and starts recording — no manual setup needed."
            color="bg-blue-600/20"
          />
          <FeatureCard
            icon={<Sparkles className="h-6 w-6 text-violet-300" />}
            title="AI Transcription"
            description="Powered by OpenAI Whisper for accurate real-time transcription with full-text search."
            color="bg-violet-600/20"
          />
          <FeatureCard
            icon={<FileText className="h-6 w-6 text-emerald-300" />}
            title="Smart Summaries"
            description="Gemini-powered executive summaries, key topics, action items, and decisions — instantly."
            color="bg-emerald-600/20"
          />
          <FeatureCard
            icon={<MessageSquare className="h-6 w-6 text-orange-300" />}
            title="RAG Chat"
            description="Ask questions about any meeting and get instant, cited answers from the transcript."
            color="bg-orange-600/20"
          />
          <FeatureCard
            icon={<Radio className="h-6 w-6 text-red-300" />}
            title="Live Updates"
            description="Real-time transcript streaming via Supabase Realtime — watch text appear as the meeting progresses."
            color="bg-red-600/20"
          />
          <FeatureCard
            icon={<TrendingUp className="h-6 w-6 text-indigo-300" />}
            title="Analytics"
            description="Track visitor activity, session counts, and usage patterns from your personal dashboard."
            color="bg-indigo-600/20"
          />
        </div>

        {/* ── Status flow diagram ── */}
        <div className="mt-20 bg-white/5 border border-white/10 rounded-2xl p-8">
          <h2 className="text-2xl font-bold text-white mb-2">How It Works</h2>
          <p className="text-slate-400 text-sm mb-8">End-to-end automated pipeline</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {[
              { label: 'Create Session', color: 'from-slate-700 to-slate-600' },
              { label: '→', color: '' },
              { label: 'Bot Joins Meet', color: 'from-amber-700 to-amber-600' },
              { label: '→', color: '' },
              { label: 'Live Recording', color: 'from-red-700 to-red-600' },
              { label: '→', color: '' },
              { label: 'AI Transcription', color: 'from-violet-700 to-violet-600' },
              { label: '→', color: '' },
              { label: 'Smart Summary', color: 'from-emerald-700 to-emerald-600' },
            ].map((step, i) =>
              step.label === '→' ? (
                <span key={i} className="text-slate-500 text-lg font-bold hidden sm:block">→</span>
              ) : (
                <span
                  key={i}
                  className={`px-4 py-2 rounded-xl text-white text-sm font-semibold bg-gradient-to-r ${step.color}`}
                >
                  {step.label}
                </span>
              )
            )}
          </div>
        </div>
      </main>

      {/* ── Footer ── */}
      <footer className="relative border-t border-white/10 mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-center">
          <p className="text-slate-500 text-sm">
            © {new Date().getFullYear()} Meeting Intelligence Bot · Powered by Google Gemini, OpenAI Whisper, and Supabase
          </p>
          <p className="text-slate-600 text-xs mt-1">v1.0.0 · Production Ready</p>
        </div>
      </footer>

      {/* ── Floating Bot Live Indicator (bottom-right) ── */}
      <BotLiveIndicator
        sessions={activeSessions}
        onView={() => router.push('/dashboard')}
      />
    </div>
  );
}
