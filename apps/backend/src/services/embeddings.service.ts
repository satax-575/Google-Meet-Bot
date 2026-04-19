import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

export class EmbeddingsService {
  private apiKey: string;
  private apiUrl = 'https://api.openai.com/v1/embeddings';
  private model = 'text-embedding-3-small';

  constructor() {
    if (!config.openai.apiKey) {
      throw new Error('OpenAI API key not configured');
    }
    this.apiKey = config.openai.apiKey;
  }

  private async fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 30000): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }

  async generateEmbedding(text: string): Promise<number[]> {
    try {
      const response = await this.fetchWithTimeout(this.apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: this.model, input: text }),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`OpenAI Embeddings API error: ${response.status} ${error}`);
      }

      const result = await response.json() as { data: Array<{ embedding: number[] }> };
      return result.data[0].embedding;
    } catch (error) {
      logger.error({ err: error }, 'Embedding generation failed');
      throw error;
    }
  }

  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    try {
      logger.info({ count: texts.length }, 'Generating batch embeddings');
      const batchSize = 100;
      const embeddings: number[][] = [];

      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize);

        const response = await this.fetchWithTimeout(this.apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ model: this.model, input: batch }),
        });

        if (!response.ok) {
          const error = await response.text();
          throw new Error(`OpenAI Embeddings API error: ${response.status} ${error}`);
        }

        const result = await response.json() as { data: Array<{ embedding: number[] }> };
        embeddings.push(...result.data.map((item) => item.embedding));

        logger.info({ processed: Math.min(i + batchSize, texts.length), total: texts.length }, 'Batch embeddings progress');

        if (i + batchSize < texts.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      logger.info({ count: embeddings.length }, 'Batch embeddings completed');
      return embeddings;
    } catch (error) {
      logger.error({ err: error }, 'Batch embedding generation failed');
      throw error;
    }
  }

  async generateTranscriptEmbeddings(transcriptChunks: Array<{ id: string; text: string }>): Promise<Array<{ id: string; embedding: number[] }>> {
    try {
      const texts = transcriptChunks.map(chunk => chunk.text);
      const embeddings = await this.generateBatchEmbeddings(texts);
      return transcriptChunks.map((chunk, index) => ({ id: chunk.id, embedding: embeddings[index] }));
    } catch (error) {
      logger.error({ err: error }, 'Transcript embeddings generation failed');
      throw error;
    }
  }
}
