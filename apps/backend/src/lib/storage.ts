import { Storage } from '@google-cloud/storage';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

// Initialize GCP Storage client
export const storage = new Storage({
  projectId: config.gcp.projectId,
  // In production, use service account key from Secret Manager
  // For now, it will use Application Default Credentials
});

export const audioBucket = storage.bucket(config.gcp.storageBucketAudio);
export const exportsBucket = storage.bucket(config.gcp.storageBucketExports);

// Helper functions for audio storage
export async function uploadAudioChunk(
  sessionId: string,
  chunkIndex: number,
  audioBuffer: Buffer
): Promise<string> {
  const filename = `${sessionId}/chunk-${chunkIndex.toString().padStart(4, '0')}.webm`;
  const file = audioBucket.file(filename);
  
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
    
    // Make file publicly readable (optional, for development)
    // await file.makePublic();
    
    const publicUrl = `https://storage.googleapis.com/${config.gcp.storageBucketAudio}/${filename}`;
    
    logger.info({ sessionId, chunkIndex, url: publicUrl }, 'Audio chunk uploaded');
    
    return publicUrl;
  } catch (error) {
    logger.error({ err: error, sessionId, chunkIndex }, 'Failed to upload audio chunk');
    throw error;
  }
}

export async function downloadAudioChunk(sessionId: string, chunkIndex: number): Promise<Buffer> {
  const filename = `${sessionId}/chunk-${chunkIndex.toString().padStart(4, '0')}.webm`;
  const file = audioBucket.file(filename);
  
  try {
    const [buffer] = await file.download();
    logger.info({ sessionId, chunkIndex }, 'Audio chunk downloaded');
    return buffer;
  } catch (error) {
    logger.error({ err: error, sessionId, chunkIndex }, 'Failed to download audio chunk');
    throw error;
  }
}

export async function deleteSessionAudio(sessionId: string): Promise<void> {
  try {
    await audioBucket.deleteFiles({
      prefix: `${sessionId}/`,
    });
    logger.info({ sessionId }, 'Session audio deleted');
  } catch (error) {
    logger.error({ err: error, sessionId }, 'Failed to delete session audio');
    throw error;
  }
}

// Helper functions for export storage
export async function uploadExport(
  sessionId: string,
  format: string,
  content: Buffer | string
): Promise<string> {
  const timestamp = Date.now();
  const filename = `${sessionId}/export-${timestamp}.${format}`;
  const file = exportsBucket.file(filename);
  
  try {
    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content;
    
    await file.save(buffer, {
      metadata: {
        contentType: getContentType(format),
        metadata: {
          sessionId,
          format,
          exportedAt: new Date().toISOString(),
        },
      },
    });
    
    // Generate signed URL (valid for 7 days)
    const [signedUrl] = await file.getSignedUrl({
      action: 'read',
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
    });
    
    logger.info({ sessionId, format, url: signedUrl }, 'Export uploaded');
    
    return signedUrl;
  } catch (error) {
    logger.error({ err: error, sessionId, format }, 'Failed to upload export');
    throw error;
  }
}

export async function listSessionExports(sessionId: string): Promise<string[]> {
  try {
    const [files] = await exportsBucket.getFiles({
      prefix: `${sessionId}/`,
    });
    
    const urls = await Promise.all(
      files.map(async (file) => {
        const [signedUrl] = await file.getSignedUrl({
          action: 'read',
          expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
        });
        return signedUrl;
      })
    );
    
    return urls;
  } catch (error) {
    logger.error({ err: error, sessionId }, 'Failed to list session exports');
    throw error;
  }
}

function getContentType(format: string): string {
  const contentTypes: Record<string, string> = {
    pdf: 'application/pdf',
    md: 'text/markdown',
    markdown: 'text/markdown',
    json: 'application/json',
    txt: 'text/plain',
  };
  
  return contentTypes[format] || 'application/octet-stream';
}

// Test bucket connectivity
export async function testStorageConnection(): Promise<boolean> {
  try {
    await audioBucket.exists();
    await exportsBucket.exists();
    logger.info('GCP Storage connection successful');
    return true;
  } catch (error) {
    logger.error({ err: error }, 'GCP Storage connection failed');
    return false;
  }
}
