import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

interface TranscriptionSegment {
  text: string;
  start: number;
  end: number;
  confidence?: number;
}

interface TranscriptionResult {
  text: string;
  segments: TranscriptionSegment[];
  language: string;
  duration: number;
}

export class WhisperService {
  private apiKey: string;
  private apiUrl = 'https://api.openai.com/v1/audio/transcriptions';

  constructor() {
    if (!config.openai.apiKey) {
      throw new Error('OpenAI API key not configured');
    }
    this.apiKey = config.openai.apiKey;
  }

  async transcribe(audioBuffer: Buffer, language?: string): Promise<TranscriptionResult> {
    try {
      logger.info({ size: audioBuffer.length, language }, 'Starting transcription');

      const formData = new FormData();
      const audioBlob = new Blob([audioBuffer], { type: 'audio/webm' });
      formData.append('file', audioBlob, 'audio.webm');
      formData.append('model', 'whisper-1');
      formData.append('response_format', 'verbose_json');
      formData.append('timestamp_granularities[]', 'segment');
      if (language) formData.append('language', language);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000); // 2 min timeout

      let response: Response;
      try {
        response = await fetch(this.apiUrl, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${this.apiKey}` },
          body: formData,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Whisper API error: ${response.status} ${error}`);
      }

      const result = await response.json() as {
        text: string;
        segments: Array<{ text: string; start: number; end: number; confidence?: number }>;
        language: string;
        duration: number;
      };

      logger.info({
        textPreview: result.text.substring(0, 100),
        segments: result.segments?.length || 0,
        language: result.language,
        duration: result.duration,
      }, 'Transcription completed');

      return {
        text: result.text,
        segments: result.segments || [],
        language: result.language,
        duration: result.duration,
      };
    } catch (error) {
      logger.error({ err: error }, 'Transcription failed');
      throw error;
    }
  }

  async transcribeChunk(audioBuffer: Buffer, chunkIndex: number, language?: string): Promise<TranscriptionSegment[]> {
    try {
      const result = await this.transcribe(audioBuffer, language);
      const chunkOffset = chunkIndex * 30; // 30 seconds per chunk
      return result.segments.map(seg => ({
        text: seg.text,
        start: seg.start + chunkOffset,
        end: seg.end + chunkOffset,
        confidence: seg.confidence,
      }));
    } catch (error) {
      logger.error({ err: error, chunkIndex }, 'Chunk transcription failed');
      throw error;
    }
  }
}
