import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

interface ActionItem {
  text: string;
  assignee: string | null;
  priority: 'high' | 'medium' | 'low';
}

interface SummaryResult {
  executiveSummary: string;
  keyTopics: string[];
  actionItems: ActionItem[];
  decisions: string[];
  sentiment: 'positive' | 'neutral' | 'negative';
  confidenceScore: number;
}

export class GeminiService {
  private apiKey: string;
  private apiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent';

  constructor() {
    if (!config.gemini.apiKey) {
      throw new Error('Gemini API key not configured');
    }
    this.apiKey = config.gemini.apiKey;
  }

  private async fetchWithTimeout(url: string, options: RequestInit, timeoutMs = 60000): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }

  async summarize(transcript: string): Promise<SummaryResult> {
    try {
      logger.info({ transcriptLength: transcript.length }, 'Starting summarization');

      const prompt = `You are an expert meeting summarizer. Analyze the following meeting transcript and provide a structured summary.

Transcript:
${transcript}

Provide your response in the following JSON format:
{
  "executiveSummary": "A concise 2-3 sentence summary of the meeting",
  "keyTopics": ["topic1", "topic2", "topic3"],
  "actionItems": [
    {
      "text": "Action item description",
      "assignee": "Person's name or null if not mentioned",
      "priority": "high|medium|low"
    }
  ],
  "decisions": ["decision1", "decision2"],
  "sentiment": "positive|neutral|negative",
  "confidenceScore": 0.95
}

Focus on:
- Main discussion points and outcomes
- Concrete action items with owners
- Key decisions made
- Overall meeting sentiment
- Be concise and actionable`;

      const response = await this.fetchWithTimeout(`${this.apiUrl}?key=${this.apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, topK: 40, topP: 0.95, maxOutputTokens: 2048 },
        }),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Gemini API error: ${response.status} ${error}`);
      }

      const result = await response.json() as {
        candidates: Array<{ content: { parts: Array<{ text: string }> } }>;
      };
      const generatedText = result.candidates[0].content.parts[0].text;

      let jsonText = generatedText;
      const jsonMatch = generatedText.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch) jsonText = jsonMatch[1];

      const summary = JSON.parse(jsonText) as SummaryResult;

      logger.info({
        topics: summary.keyTopics.length,
        actionItems: summary.actionItems.length,
        sentiment: summary.sentiment,
      }, 'Summarization completed');

      return summary;
    } catch (error) {
      logger.error({ err: error }, 'Summarization failed');
      throw error;
    }
  }

  async generateChunkedSummary(transcriptChunks: string[]): Promise<SummaryResult> {
    try {
      logger.info({ chunks: transcriptChunks.length }, 'Starting chunked summarization');

      const fullTranscript = transcriptChunks.join('\n\n');
      if (fullTranscript.length < 30000) {
        return await this.summarize(fullTranscript);
      }

      const chunkSummaries: string[] = [];
      for (let i = 0; i < transcriptChunks.length; i++) {
        const chunkSummary = await this.summarizeChunk(transcriptChunks[i], i);
        chunkSummaries.push(chunkSummary);
        if (i < transcriptChunks.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      return await this.summarize(chunkSummaries.join('\n\n'));
    } catch (error) {
      logger.error({ err: error }, 'Chunked summarization failed');
      throw error;
    }
  }

  private async summarizeChunk(chunk: string, index: number): Promise<string> {
    const prompt = `Summarize this portion (part ${index + 1}) of a meeting transcript in 2-3 sentences, focusing on key points and decisions:\n\n${chunk}`;

    const response = await this.fetchWithTimeout(`${this.apiUrl}?key=${this.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
      }),
    });

    if (!response.ok) throw new Error(`Gemini API error: ${response.status}`);

    const result = await response.json() as {
      candidates: Array<{ content: { parts: Array<{ text: string }> } }>;
    };
    return result.candidates[0].content.parts[0].text;
  }
}
