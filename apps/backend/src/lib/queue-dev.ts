import { logger } from '../utils/logger.js';

// Development mode queue - simulates job processing without Redis
// This allows local development without Redis connection

export interface BotLaunchJobData {
  sessionId: string;
  meetUrl: string;
  userId: string;
  botName?: string;
}

export interface TranscriptionJobData {
  sessionId: string;
  audioChunkId: string;
  audioUrl: string;
  chunkIndex: number;
}

export interface AIPipelineJobData {
  sessionId: string;
  transcriptId: string;
  tasks: ('summarize' | 'diarize' | 'embed')[];
}

export interface ExportJobData {
  sessionId: string;
  userId: string;
  format: 'pdf' | 'markdown' | 'json';
  includeTranscript: boolean;
  includeSummary: boolean;
}

// Simulated job queue for development
export async function launchBot(data: BotLaunchJobData) {
  logger.info({ sessionId: data.sessionId }, '[DEV MODE] Bot launch job queued (simulated)');
  return { id: `dev-job-${Date.now()}`, data };
}

export async function transcribeAudio(data: TranscriptionJobData) {
  logger.info({ audioChunkId: data.audioChunkId }, '[DEV MODE] Transcription job queued (simulated)');
  return { id: `dev-job-${Date.now()}`, data };
}

export async function processAIPipeline(data: AIPipelineJobData) {
  logger.info({ sessionId: data.sessionId, tasks: data.tasks }, '[DEV MODE] AI pipeline job queued (simulated)');
  return { id: `dev-job-${Date.now()}`, data };
}

export async function generateExport(data: ExportJobData) {
  logger.info({ sessionId: data.sessionId, format: data.format }, '[DEV MODE] Export job queued (simulated)');
  return { id: `dev-job-${Date.now()}`, data };
}

export async function closeQueues() {
  logger.info('[DEV MODE] Queues closed (simulated)');
}

logger.info('[DEV MODE] Using simulated job queue (no Redis connection)');
