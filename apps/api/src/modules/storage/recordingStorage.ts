import fs from 'node:fs/promises';
import path from 'node:path';
import { logger } from '../../shared/logger';
import { ensureSeekableWebm } from './webmSeekIndex';

export type RecordingStreamType = 'SCREEN_MIC' | 'CAMERA_MIC' | 'AUDIO';

export interface StoredRecordingChunkResult {
  storage_provider: 'azure-blob' | 'local-blob-store';
  blob_path: string;
  chunk_size_bytes: number;
  total_size_bytes: number;
}

export interface IRecordingStorage {
  appendChunk(params: {
    organisationId: string;
    sessionId: string;
    streamType: RecordingStreamType;
    chunk: Buffer;
  }): Promise<StoredRecordingChunkResult>;
  readRecording(blobPath: string, fallbackDurationSeconds?: number): Promise<Buffer | null>;
}

const LOCAL_RECORDINGS_ROOT = path.resolve(__dirname, '..', '..', '..', 'storage', 'recordings');

function safeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Storage abstraction ready for Azure Blob Storage.
 * When `AZURE_STORAGE_BLOB_SAS_URL` or `AZURE_STORAGE_CONTAINER_URL` is configured,
 * finalized blobs can be mirrored to Azure Block/Append Blobs; locally, chunks append
 * directly under `apps/api/storage/recordings/<orgId>/<sessionId>/`.
 */
class LocalAndAzureRecordingStorage implements IRecordingStorage {
  private readonly azureContainerUrl = process.env.AZURE_STORAGE_CONTAINER_URL?.trim();
  private readonly azureSasToken = process.env.AZURE_STORAGE_SAS_TOKEN?.trim();

  async appendChunk(params: {
    organisationId: string;
    sessionId: string;
    streamType: RecordingStreamType;
    chunk: Buffer;
  }): Promise<StoredRecordingChunkResult> {
    const orgDir = safeSegment(params.organisationId);
    const sessDir = safeSegment(params.sessionId);
    const fileName = `${safeSegment(params.streamType)}.webm`;
    const relativeBlobPath = `${orgDir}/${sessDir}/${fileName}`;
    const fullPath = path.join(LOCAL_RECORDINGS_ROOT, orgDir, sessDir, fileName);

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.appendFile(fullPath, params.chunk);
    const stat = await fs.stat(fullPath);

    // Optional live Azure Append/Block Blob mirror when configured
    if (this.azureContainerUrl && this.azureSasToken) {
      try {
        const cleanBase = this.azureContainerUrl.replace(/\/+$/, '');
        const cleanSas = this.azureSasToken.replace(/^\?/, '');
        const targetUrl = `${cleanBase}/${relativeBlobPath}?${cleanSas}`;
        await fetch(targetUrl, {
          method: 'PUT',
          headers: {
            'x-ms-blob-type': 'BlockBlob',
            'Content-Type': 'video/webm',
          },
          body: await fs.readFile(fullPath),
          signal: AbortSignal.timeout(10_000),
        });
        return {
          storage_provider: 'azure-blob',
          blob_path: targetUrl.split('?')[0],
          chunk_size_bytes: params.chunk.length,
          total_size_bytes: stat.size,
        };
      } catch (err) {
        logger.warn(
          { err: (err as Error).message, relativeBlobPath },
          'Azure Blob mirror upload failed; kept local recording artifact'
        );
      }
    }

    return {
      storage_provider: 'local-blob-store',
      blob_path: relativeBlobPath,
      chunk_size_bytes: params.chunk.length,
      total_size_bytes: stat.size,
    };
  }

  async readRecording(blobPath: string, fallbackDurationSeconds?: number): Promise<Buffer | null> {
    if (blobPath.startsWith('http://') || blobPath.startsWith('https://')) {
      const sas = this.azureSasToken ? `?${this.azureSasToken.replace(/^\?/, '')}` : '';
      const res = await fetch(`${blobPath}${sas}`);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return ensureSeekableWebm(buf, fallbackDurationSeconds);
    }
    const normalized = path.normalize(blobPath).replace(/^(\.\.(\/|\\|$))+/, '');
    const candidates = [
      path.join(LOCAL_RECORDINGS_ROOT, normalized),
      path.join(path.resolve(process.cwd(), 'storage', 'recordings'), normalized),
    ];
    for (const fullPath of candidates) {
      if (
        !fullPath.startsWith(LOCAL_RECORDINGS_ROOT) &&
        !fullPath.startsWith(path.resolve(process.cwd(), 'storage', 'recordings'))
      ) {
        continue;
      }
      try {
        const raw = await fs.readFile(fullPath);
        const seekable = ensureSeekableWebm(raw, fallbackDurationSeconds);
        if (seekable !== raw) {
          // Persist seekable SeekHead/Duration/Cues index back once so future reads & downloads seek cleanly
          await fs.writeFile(fullPath, seekable).catch((err) => {
            logger.warn(
              { err: (err as Error).message, fullPath },
              'Failed to cache seek-indexed WebM back to disk'
            );
          });
        }
        return seekable;
      } catch {
        // try next candidate
      }
    }
    return null;
  }
}

export const recordingStorage: IRecordingStorage = new LocalAndAzureRecordingStorage();
