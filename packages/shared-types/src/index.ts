// Core domain types for the Meeting Intelligence Bot

export enum SessionStatus {
  WAITING = 'waiting',
  JOINING = 'joining',
  RECORDING = 'recording',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  INTERRUPTED = 'interrupted',
}

export enum SentimentType {
  POSITIVE = 'positive',
  NEUTRAL = 'neutral',
  NEGATIVE = 'negative',
}

// Database Models
export interface User {
  id: string;
  email: string;
  name: string;
  googleId: string;
  preferences: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserPreferences {
  language: string;
  autoExport: boolean;
  notificationEmail: boolean;
  calendarSync: boolean;
}

export interface Session {
  id: string;
  userId: string;
  meetUrl: string;
  botName: string;
  status: SessionStatus;
  startedAt: Date | null;
  endedAt: Date | null;
  duration: number | null; // seconds
  language: string | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Transcript {
  id: string;
  sessionId: string;
  speakerId: string | null;
  text: string;
  startTime: number; // seconds from meeting start
  endTime: number;
  confidence: number; // 0-1
  language: string | null;
  createdAt: Date;
}

export interface Speaker {
  id: string;
  sessionId: string;
  label: string; // SPEAKER_00, SPEAKER_01, etc.
  displayName: string | null;
  talkTimeSeconds: number;
  wordCount: number;
  createdAt: Date;
}

export interface Summary {
  id: string;
  sessionId: string;
  executiveSummary: string;
  keyTopics: KeyTopic[];
  actionItems: ActionItem[];
  decisionsMade: string[];
  openQuestions: string[];
  sentimentArc: SentimentPoint[];
  createdAt: Date;
  updatedAt: Date;
}

export interface KeyTopic {
  topic: string;
  speakers: string[];
  timestampStart: number;
  importance: number; // 0-1
}

export interface ActionItem {
  id: string;
  task: string;
  owner: string | null;
  deadline: string | null;
  status: 'pending' | 'completed';
  sourceSegmentId: string | null;
  integrationStatus: IntegrationStatus | null;
}

export interface IntegrationStatus {
  notion: { pushed: boolean; pageId: string | null };
  jira: { pushed: boolean; issueKey: string | null };
  googleTasks: { pushed: boolean; taskId: string | null };
}

export interface SentimentPoint {
  timestamp: number;
  sentiment: SentimentType;
  score: number; // -1 to 1
}

export interface AudioChunk {
  id: string;
  sessionId: string;
  storageUrl: string;
  duration: number;
  chunkIndex: number;
  createdAt: Date;
}

export interface TranscriptChunk {
  id: string;
  sessionId: string;
  text: string;
  embedding: number[] | null;
  metadata: Record<string, any>;
  createdAt: Date;
}

export interface AnalyticsEvent {
  id: string;
  sessionId: string;
  eventType: string;
  speakerId: string | null;
  timestamp: number;
  data: Record<string, any>;
  createdAt: Date;
}

// API Request/Response Types
export interface CreateSessionRequest {
  meetUrl: string;
  botName: string;
  language?: string;
  autoExport?: boolean;
}

export interface CreateSessionResponse {
  sessionId: string;
  status: SessionStatus;
  message: string;
}

export interface GetSessionResponse {
  session: Session;
  speakers: Speaker[];
  transcriptCount: number;
  summary: Summary | null;
}

export interface GetTranscriptResponse {
  transcripts: Transcript[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface GetSummaryResponse {
  summary: Summary;
  session: Session;
}

export interface ChatRequest {
  sessionId: string;
  query: string;
  conversationHistory?: ChatMessage[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export interface ChatResponse {
  answer: string;
  citations: Citation[];
  confidence: number;
}

export interface Citation {
  transcriptId: string;
  text: string;
  timestamp: number;
  speaker: string | null;
}

// Bot-specific types
export interface BotLaunchParams {
  sessionId: string;
  meetUrl: string;
  botName: string;
  backendWebhookUrl: string;
}

export interface BotStatusUpdate {
  sessionId: string;
  status: SessionStatus;
  message: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface AudioStreamChunk {
  sessionId: string;
  chunkIndex: number;
  audioData: Buffer;
  duration: number;
  timestamp: Date;
}

// AI Pipeline types
export interface TranscriptionJob {
  sessionId: string;
  audioChunkUrl: string;
  chunkIndex: number;
}

export interface TranscriptionResult {
  sessionId: string;
  chunkIndex: number;
  segments: TranscriptSegment[];
  language: string;
}

export interface TranscriptSegment {
  text: string;
  startTime: number;
  endTime: number;
  confidence: number;
}

export interface DiarizationJob {
  sessionId: string;
  audioUrl: string;
  transcriptSegments: TranscriptSegment[];
}

export interface DiarizationResult {
  sessionId: string;
  speakers: SpeakerSegment[];
}

export interface SpeakerSegment {
  label: string; // SPEAKER_00, etc.
  startTime: number;
  endTime: number;
  confidence: number;
}

export interface SummarizationJob {
  sessionId: string;
  diarizedTranscript: DiarizedTranscript[];
}

export interface DiarizedTranscript {
  speaker: string;
  text: string;
  startTime: number;
  endTime: number;
}

export interface SummarizationResult {
  sessionId: string;
  summary: Summary;
}

// Export types
export interface ExportRequest {
  sessionId: string;
  format: 'pdf' | 'markdown' | 'json';
  includeTranscript: boolean;
  includeAnalytics: boolean;
}

export interface ExportResponse {
  exportUrl: string;
  expiresAt: Date;
}

// Analytics types
export interface SpeakerAnalytics {
  speakerId: string;
  displayName: string;
  talkTimeSeconds: number;
  talkTimePercentage: number;
  wordCount: number;
  averageSentiment: number;
  topicsDiscussed: string[];
}

export interface SessionAnalytics {
  sessionId: string;
  totalDuration: number;
  speakerCount: number;
  wordCount: number;
  topicCount: number;
  actionItemCount: number;
  averageSentiment: number;
  speakerAnalytics: SpeakerAnalytics[];
}

// Error types
export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, any>;
}

// WebSocket event types
export type WebSocketEvent =
  | { type: 'session:status'; data: BotStatusUpdate }
  | { type: 'transcript:chunk'; data: Transcript }
  | { type: 'processing:progress'; data: { sessionId: string; stage: string; progress: number } }
  | { type: 'summary:ready'; data: { sessionId: string } }
  | { type: 'error'; data: ApiError };
