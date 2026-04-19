-- Enable pgvector extension for embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  preferences JSONB DEFAULT '{"language": "en", "autoExport": false, "notificationEmail": true, "calendarSync": false}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sessions table
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  meet_url TEXT NOT NULL,
  bot_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration INTEGER,
  language TEXT DEFAULT 'en',
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcripts table
CREATE TABLE transcripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  speaker_id UUID,
  text TEXT NOT NULL,
  start_time FLOAT NOT NULL,
  end_time FLOAT NOT NULL,
  confidence FLOAT NOT NULL,
  language TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Speakers table
CREATE TABLE speakers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  display_name TEXT,
  talk_time_seconds INTEGER DEFAULT 0,
  word_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Summaries table
CREATE TABLE summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  executive_summary TEXT NOT NULL,
  key_topics JSONB DEFAULT '[]',
  action_items JSONB DEFAULT '[]',
  decisions_made JSONB DEFAULT '[]',
  open_questions JSONB DEFAULT '[]',
  sentiment_arc JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcript chunks (for RAG/semantic search)
CREATE TABLE transcript_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  embedding vector(1536),
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audio chunks
CREATE TABLE audio_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  storage_url TEXT NOT NULL,
  duration FLOAT NOT NULL,
  chunk_index INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Analytics events
CREATE TABLE analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  speaker_id UUID,
  timestamp FLOAT NOT NULL,
  data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_transcripts_session_id ON transcripts(session_id);
CREATE INDEX idx_speakers_session_id ON speakers(session_id);
CREATE INDEX idx_summaries_session_id ON summaries(session_id);
CREATE INDEX idx_transcript_chunks_session_id ON transcript_chunks(session_id);
CREATE INDEX idx_audio_chunks_session_id ON audio_chunks(session_id);
CREATE INDEX idx_analytics_events_session_id ON analytics_events(session_id);

-- Create HNSW index for vector similarity search
CREATE INDEX ON transcript_chunks USING hnsw (embedding vector_cosine_ops);

-- Enable Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcript_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE audio_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies (users can only access their own data)
CREATE POLICY "Users can view own data" ON users 
  FOR SELECT USING (firebase_uid = auth.jwt() ->> 'sub');

CREATE POLICY "Users can update own data" ON users 
  FOR UPDATE USING (firebase_uid = auth.jwt() ->> 'sub');

CREATE POLICY "Users can view own sessions" ON sessions 
  FOR SELECT USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can create own sessions" ON sessions 
  FOR INSERT WITH CHECK (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can update own sessions" ON sessions 
  FOR UPDATE USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can delete own sessions" ON sessions 
  FOR DELETE USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can view own transcripts" ON transcripts 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own speakers" ON speakers 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own summaries" ON summaries 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own transcript chunks" ON transcript_chunks 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own audio chunks" ON audio_chunks 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own analytics" ON analytics_events 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));
