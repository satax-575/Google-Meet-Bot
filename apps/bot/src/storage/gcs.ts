import { Storage } from '@google-cloud/storage';
import { logger } from '../utils/logger.js';

const storage = new Storage({ projectId: process.env.GCP_PROJECT_ID });

/**
 * Audio bucket name — must match GCP_STORAGE_BUCKET_AUDIO env var
 * used by the backend worker. Defaults to the standard naming convention.
 */
const AUDIO_BUCKET =
  process.env.GCP_STORAGE_BUCKET_AUDIO ||
  `meet-bot-audio-${process.env.GCP_PROJECT_ID || 'meet-bot-app'}`;

export async function uploadAudioChunk(
  sessionId: string,
  chunkIndex: number,
  audioBuffer: Buffer
): Promise<string> {
  const filename = `${sessionId}/chunk-${chunkIndex.toString().padStart(4, '0')}.webm`;
  const bucket = storage.bucket(AUDIO_BUCKET);
  const file = bucket.file(filename);

  try {
    await file.save(audioBuffer, {
      metadata: {
        contentType: 'audio/webm',
        metadata: {
          sessionId,
          chunkIndex: chunkIndex.toString(),
          uploadedAt: new Date().toISOString(),
        },
      },
    });

    const gcsUrl = `gs://${AUDIO_BUCKET}/${filename}`;
    logger.info({ sessionId, chunkIndex, gcsUrl }, 'Audio chunk uploaded to GCS');
    return gcsUrl;
  } catch (error) {
    logger.error({ err: error, sessionId, chunkIndex }, 'Failed to upload audio chunk to GCS');
    throw error;
  }
}
