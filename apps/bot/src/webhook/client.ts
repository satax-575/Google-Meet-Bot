import { logger } from '../utils/logger.js';

export class WebhookClient {
  constructor(
    private webhookUrl: string,
    private secret: string,
    private sessionId: string
  ) {}

  async sendStatus(status: string, message: string, metadata?: any) {
    try {
      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-webhook-secret': this.secret,
        },
        body: JSON.stringify({
          sessionId: this.sessionId,
          status,
          message,
          metadata: {
            timestamp: new Date().toISOString(),
            ...metadata,
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Webhook failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      logger.info({ sessionId: this.sessionId, status, message }, 'Webhook sent successfully');
    } catch (error) {
      logger.error({ error, sessionId: this.sessionId, status, message }, 'Failed to send webhook');
      // Don't throw - webhook failures shouldn't crash the bot
    }
  }

  async sendParticipants(participants: string[]) {
    await this.sendStatus('participants_update', 'Participant list updated', { participants });
  }

  async sendAudioChunk(chunkIndex: number, audioUrl: string) {
    await this.sendStatus('audio_chunk', 'Audio chunk uploaded', { chunkIndex, audioUrl });
  }
}
