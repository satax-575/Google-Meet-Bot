import { Page } from 'playwright';
import { logger } from '../utils/logger.js';
import { uploadAudioChunk } from '../storage/gcs.js';

export class AudioCapturer {
  private isCapturing = false;
  private chunkIndex = 0;
  private pollIntervalHandle: NodeJS.Timeout | null = null;

  constructor(
    private page: Page,
    private sessionId: string
  ) {}

  async start() {
    if (this.isCapturing) {
      logger.warn('Audio capture already started');
      return;
    }

    try {
      logger.info('🎙️ Starting audio capture...');

      await this.page.addScriptTag({
        content: `
          (function() {
            window.audioCapture = {
              chunks: [],
              mediaRecorder: null,

              async start() {
                try {
                  const stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                      echoCancellation: false,
                      noiseSuppression: false,
                      autoGainControl: false,
                    }
                  });

                  const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                    ? 'audio/webm;codecs=opus'
                    : 'audio/webm';

                  this.mediaRecorder = new MediaRecorder(stream, {
                    mimeType,
                    audioBitsPerSecond: 128000,
                  });

                  this.mediaRecorder.ondataavailable = (event) => {
                    if (event.data && event.data.size > 0) {
                      this.chunks.push(event.data);
                    }
                  };

                  this.mediaRecorder.onerror = (event) => {
                    console.error('MediaRecorder error:', event);
                  };

                  // Collect chunks every 30 seconds
                  this.mediaRecorder.start(30000);
                  console.log('Audio capture started with mimeType:', mimeType);
                  return true;
                } catch (error) {
                  console.error('Failed to start audio capture:', error);
                  return false;
                }
              },

              async getChunk() {
                if (this.chunks.length === 0) return null;
                const chunk = this.chunks.shift();
                return new Promise((resolve) => {
                  const reader = new FileReader();
                  reader.onloadend = () => resolve(reader.result);
                  reader.readAsDataURL(chunk);
                });
              },

              stop() {
                if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
                  this.mediaRecorder.stop();
                  this.mediaRecorder.stream.getTracks().forEach(track => track.stop());
                }
              }
            };
          })();
        `,
      });

      const started = await this.page.evaluate(() => {
        return (window as any).audioCapture.start();
      });

      if (!started) throw new Error('Failed to start audio capture in browser context');

      this.isCapturing = true;
      logger.info('✅ Audio capture started');
      this.startChunkPolling();
    } catch (error) {
      logger.error({ error }, 'Failed to start audio capture');
      throw error;
    }
  }

  private startChunkPolling() {
    this.pollIntervalHandle = setInterval(async () => {
      if (!this.isCapturing) {
        if (this.pollIntervalHandle) clearInterval(this.pollIntervalHandle);
        return;
      }

      try {
        const chunkData = await this.page.evaluate(() => {
          return (window as any).audioCapture.getChunk();
        });

        if (chunkData) {
          await this.processChunk(chunkData as string);
        }
      } catch (error) {
        logger.error({ error }, 'Error polling audio chunk');
      }
    }, 5000);
  }

  private async processChunk(chunkDataUrl: string) {
    try {
      logger.info({ chunkIndex: this.chunkIndex, sessionId: this.sessionId }, 'Processing audio chunk');

      // Decode base64 data URL to buffer
      const base64Data = chunkDataUrl.split(',')[1];
      if (!base64Data) {
        logger.warn({ chunkIndex: this.chunkIndex }, 'Empty audio chunk, skipping');
        return;
      }

      const audioBuffer = Buffer.from(base64Data, 'base64');
      const storageUrl = await uploadAudioChunk(this.sessionId, this.chunkIndex, audioBuffer);

      logger.info({ chunkIndex: this.chunkIndex, storageUrl }, 'Audio chunk uploaded to GCS');
      this.chunkIndex++;
    } catch (error) {
      logger.error({ error, chunkIndex: this.chunkIndex }, 'Failed to process audio chunk');
    }
  }

  async stop() {
    if (!this.isCapturing) return;

    try {
      logger.info('🛑 Stopping audio capture...');

      if (this.pollIntervalHandle) {
        clearInterval(this.pollIntervalHandle);
        this.pollIntervalHandle = null;
      }

      await this.page.evaluate(() => {
        (window as any).audioCapture.stop();
      }).catch(() => {}); // Page may already be closed

      this.isCapturing = false;
      logger.info('✅ Audio capture stopped');
    } catch (error) {
      logger.error({ error }, 'Error stopping audio capture');
    }
  }

  getChunkCount(): number {
    return this.chunkIndex;
  }
}
