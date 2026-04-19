const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export class ApiClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor() {
    this.baseUrl = API_URL;
  }

  setToken(token: string) {
    this.token = token;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    try {
      const headers: Record<string, string> = {
        ...(this.token && { Authorization: `Bearer ${this.token}` }),
        ...(options.headers as Record<string, string> || {}),
      };

      if (options.body) {
        headers['Content-Type'] = 'application/json';
      }

      const response = await fetch(`${this.baseUrl}${endpoint}`, { ...options, headers });

      if (!response || !response.ok) {
        const status = response?.status || 0;
        const text = response ? await response.text() : '';
        let errorMessage = `HTTP ${status}`;
        if (text) {
          try {
            const json = JSON.parse(text);
            errorMessage = json.message || json.error || errorMessage;
          } catch {
            errorMessage = text || errorMessage;
          }
        }
        throw new Error(errorMessage);
      }

      return response.json();
    } catch (error: any) {
      if (!error?.message?.includes('not yet available') && !error?.message?.includes('404')) {
        console.error('API request failed:', endpoint, error?.message || error);
      }
      throw error;
    }
  }

  // ── Sessions ──────────────────────────────────────────────────────────────
  async createSession(data: { meetUrl: string; botName: string; language?: string }) {
    return this.request<{ sessionId: string; status: string; message: string }>(
      '/api/sessions',
      { method: 'POST', body: JSON.stringify(data) }
    );
  }

  async getSessions() {
    return this.request<{ sessions: any[]; total: number }>('/api/sessions');
  }

  async getSession(sessionId: string) {
    return this.request<{ session: any; transcriptCount: number; summary: any }>(
      `/api/sessions/${sessionId}`
    );
  }

  async stopSession(sessionId: string) {
    return this.request<{ message: string }>(
      `/api/sessions/${sessionId}/stop`,
      { method: 'DELETE' }
    );
  }

  // ── Transcripts ───────────────────────────────────────────────────────────
  async getTranscripts(sessionId: string, page = 1, limit = 50) {
    return this.request<{ transcripts: any[]; total: number; page: number; limit: number }>(
      `/api/transcripts/${sessionId}?page=${page}&limit=${limit}`
    );
  }

  // ── Summaries ─────────────────────────────────────────────────────────────
  async getSummary(sessionId: string) {
    return this.request<{ summary: any }>(`/api/summaries/${sessionId}`);
  }

  // ── Chat ──────────────────────────────────────────────────────────────────
  async chat(sessionId: string, query: string, conversationHistory: any[] = []) {
    return this.request<{ answer: string; sources: any[] }>(
      `/api/chat/${sessionId}`,
      { method: 'POST', body: JSON.stringify({ query, conversationHistory }) }
    );
  }

  // ── Health ────────────────────────────────────────────────────────────────
  async health() {
    return this.request<{ status: string; timestamp: string; uptime: number; checks: any }>(
      '/api/health'
    );
  }

  // ── Analytics — visitor tracking ──────────────────────────────────────────
  async trackVisit(data: { page: string; referrer?: string; fingerprint?: string }) {
    try {
      await fetch(`${this.baseUrl}/api/analytics/visit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        // Use keepalive so the request completes even on page unload
        keepalive: true,
      });
    } catch {
      // Non-fatal — analytics failures must never crash the app
    }
  }

  async getAnalyticsStats() {
    return this.request<{
      visits30Days: number;
      uniqueVisitors7Days: number;
      visits24h: number;
      recentVisits: Array<{ id: string; page_path: string; referrer: string | null; country: string | null; created_at: string }>;
    }>('/api/analytics/stats');
  }
}

export const api = new ApiClient();
