import { supabase } from '../db/supabase.js';
import { logger } from '../utils/logger.js';
import { EmbeddingsService } from './embeddings.service.js';
import { config } from '../config/index.js';

interface SearchResult {
  chunkId: string;
  text: string;
  similarity: number;
  startTime: number;
  endTime: number;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ChatResponse {
  answer: string;
  sources: SearchResult[];
}

export class RAGService {
  private embeddingsService: EmbeddingsService;
  private geminiApiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent';

  constructor() {
    this.embeddingsService = new EmbeddingsService();
  }

  async searchTranscript(sessionId: string, query: string, limit = 5): Promise<SearchResult[]> {
    try {
      logger.info({ sessionId, query, limit }, 'Searching transcript');

      const queryEmbedding = await this.embeddingsService.generateEmbedding(query);

      const { data, error } = await supabase.rpc('search_transcript_chunks', {
        session_id_param: sessionId,
        query_embedding: queryEmbedding,
        match_limit: limit,
      } as any);

      if (error) throw new Error(`Search failed: ${error.message}`);

      if (!Array.isArray(data) || data.length === 0) {
        logger.info({ sessionId }, 'No relevant transcript chunks found');
        return [];
      }

      const results: SearchResult[] = data.map((row: any) => ({
        chunkId: row.id,
        text: row.text,
        similarity: row.similarity,
        startTime: row.metadata?.startTime ?? 0,
        endTime: row.metadata?.endTime ?? 0,
      }));

      logger.info({ resultsCount: results.length }, 'Search completed');
      return results;
    } catch (error) {
      logger.error({ err: error, sessionId, query }, 'Search failed');
      throw error;
    }
  }

  async chat(sessionId: string, userMessage: string, conversationHistory: ChatMessage[] = []): Promise<ChatResponse> {
    try {
      logger.info({ sessionId, message: userMessage }, 'Processing chat message');

      const sources = await this.searchTranscript(sessionId, userMessage, 5);

      if (sources.length === 0) {
        return {
          answer: "I couldn't find any relevant information in the meeting transcript to answer your question.",
          sources: [],
        };
      }

      const context = sources
        .map((source, index) => {
          const timeRange = source.startTime && source.endTime
            ? `(${this.formatTime(source.startTime)} - ${this.formatTime(source.endTime)})`
            : '';
          return `[${index + 1}] ${timeRange}\n${source.text}`;
        })
        .join('\n\n');

      const historyText = conversationHistory
        .map(msg => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`)
        .join('\n\n');

      const prompt = `You are a helpful assistant that answers questions about a meeting based on its transcript.

Meeting Transcript Context:
${context}

${historyText ? `Previous Conversation:\n${historyText}\n\n` : ''}User Question: ${userMessage}

Instructions:
- Answer the question based ONLY on the provided transcript context
- If the answer isn't in the transcript, say so clearly
- Cite specific parts of the transcript using [1], [2], etc.
- Be concise and accurate

Answer:`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);

      let response: Response;
      try {
        response = await fetch(`${this.geminiApiUrl}?key=${config.gemini.apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, topK: 40, topP: 0.95, maxOutputTokens: 1024 },
          }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Gemini API error: ${response.status} ${error}`);
      }

      const result = await response.json() as {
        candidates: Array<{ content: { parts: Array<{ text: string }> } }>;
      };
      const answer = result.candidates[0].content.parts[0].text;

      logger.info({ sessionId, sourcesUsed: sources.length }, 'Chat response generated');
      return { answer, sources };
    } catch (error) {
      logger.error({ err: error, sessionId }, 'Chat failed');
      throw error;
    }
  }

  private formatTime(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
}
