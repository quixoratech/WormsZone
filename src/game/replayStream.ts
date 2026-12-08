/**
 * Memory-safe, Blob-based streaming file writer for replay video & snapshot exports.
 *
 * Avoids loading entire long recordings into JS/native memory at once:
 *  1. Android APK native OutputStream bridge (chunked 256 KB base64 slices -> MediaStore/FileOutputStream).
 *  2. OPFS (Origin Private File System) disk-backed writable stream -> File/Blob handle (zero RAM accumulation).
 *  3. Bounded ReadableStream -> Response.blob() fallback with immediate chunk array release.
 */

const SLICE_BYTES = 256 * 1024; // 256 KB per streamed slice keeps peak heap overhead tiny on low-end phones

export interface AndroidFileSaver {
  saveBase64File?: (base64Data: string, fileName: string, mimeType: string) => string;
  openStream?: (fileName: string, mimeType: string) => string;
  writeStreamChunk?: (streamId: string, base64Chunk: string) => string;
  closeStream?: (streamId: string) => string;
  abortStream?: (streamId: string) => void;
}

export function getAndroidSaver(): AndroidFileSaver | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & { AndroidFileSaver?: AndroidFileSaver };
  if (!w.AndroidFileSaver) return null;
  if (
    typeof w.AndroidFileSaver.openStream === 'function' ||
    typeof w.AndroidFileSaver.saveBase64File === 'function'
  ) {
    return w.AndroidFileSaver;
  }
  return null;
}

export function isMobileOrLowRam(): boolean {
  if (typeof window === 'undefined') return false;
  const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return (
    uaMobile ||
    Boolean(getAndroidSaver()) ||
    (isTouch && (typeof devMem !== 'number' || devMem <= 6))
  );
}

function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const sub = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    parts.push(String.fromCharCode.apply(null, sub as unknown as number[]));
  }
  return btoa(parts.join(''));
}

function blobSliceToBase64(slice: Blob): Promise<string> {
  if (typeof slice.arrayBuffer === 'function') {
    return slice.arrayBuffer().then((buf) => uint8ToBase64(new Uint8Array(buf)));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('FileReader slice failed'));
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        const comma = reader.result.indexOf(',');
        resolve(comma >= 0 ? reader.result.slice(comma + 1) : reader.result);
      } else {
        reject(new Error('Invalid FileReader output'));
      }
    };
    reader.readAsDataURL(slice);
  });
}

async function triggerBlobDownload(
  blob: Blob,
  filename: string,
  mimeType: string,
  onRevoke?: () => void
): Promise<{ ok: boolean; location: string }> {
  // Prefer Web Share file attachment on mobile browsers when no native bridge is active
  if (
    isMobileOrLowRam() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file =
        blob instanceof File && blob.name === filename
          ? blob
          : new File([blob], filename, { type: mimeType });
      const canShare =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShare) {
        await navigator.share({ files: [file], title: filename });
        onRevoke?.();
        return { ok: true, location: 'Shared / Saved' };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onRevoke?.();
        return { ok: false, location: 'cancelled' };
      }
      // Fall through to anchor object-URL download
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      onRevoke?.();
    }, 30000);
    return { ok: true, location: 'Downloads' };
  } catch {
    onRevoke?.();
    return { ok: false, location: 'failed' };
  }
}

async function pipeBlobIntoAndroidStream(
  saver: AndroidFileSaver,
  streamId: string,
  blob: Blob
): Promise<boolean> {
  if (typeof saver.writeStreamChunk !== 'function') return false;
  for (let offset = 0; offset < blob.size; offset += SLICE_BYTES) {
    const slice = blob.slice(offset, Math.min(offset + SLICE_BYTES, blob.size));
    const b64 = await blobSliceToBase64(slice);
    const res = saver.writeStreamChunk(streamId, b64);
    if (typeof res !== 'string' || !res.startsWith('OK')) {
      return false;
    }
  }
  return true;
}

export type StreamBackend = 'android-stream' | 'opfs-stream' | 'blob-stream';

export interface ReplayStreamResult {
  ok: boolean;
  location: string;
  totalBytes: number;
  backend: StreamBackend;
}

interface OpfsWritable {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
}

interface OpfsDirHandle {
  getFileHandle: (
    name: string,
    opts?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<OpfsWritable>;
    getFile: () => Promise<File>;
  }>;
  removeEntry?: (name: string) => Promise<void>;
}

/**
 * Streams encoded Blob chunks straight to disk (Android native OutputStream or OPFS)
 * or through a bounded ReadableStream -> Blob pipeline so long recordings never exhaust RAM.
 */
export class ReplayBlobStreamWriter {
  public readonly backend: StreamBackend;
  public readonly maxBytes: number;
  public totalBytes = 0;
  public hitCap = false;

  private readonly filename: string;
  private readonly mimeType: string;
  private readonly androidSaver: AndroidFileSaver | null;
  private androidStreamId: string | null;

  private opfsDir: OpfsDirHandle | null;
  private opfsTempName: string | null;
  private opfsHandle: {
    getFile: () => Promise<File>;
  } | null;
  private opfsWritable: OpfsWritable | null;

  private fallbackChunks: Blob[] = [];
  private writeQueue: Promise<void> = Promise.resolve();
  private closed = false;
  private writeFailed = false;

  private constructor(opts: {
    backend: StreamBackend;
    maxBytes: number;
    filename: string;
    mimeType: string;
    androidSaver?: AndroidFileSaver | null;
    androidStreamId?: string | null;
    opfsDir?: OpfsDirHandle | null;
    opfsTempName?: string | null;
    opfsHandle?: { getFile: () => Promise<File> } | null;
    opfsWritable?: OpfsWritable | null;
  }) {
    this.backend = opts.backend;
    this.maxBytes = opts.maxBytes;
    this.filename = opts.filename;
    this.mimeType = opts.mimeType;
    this.androidSaver = opts.androidSaver ?? null;
    this.androidStreamId = opts.androidStreamId ?? null;
    this.opfsDir = opts.opfsDir ?? null;
    this.opfsTempName = opts.opfsTempName ?? null;
    this.opfsHandle = opts.opfsHandle ?? null;
    this.opfsWritable = opts.opfsWritable ?? null;
  }

  static async create(filename: string, mimeType: string): Promise<ReplayBlobStreamWriter> {
    // 1. Native Android APK chunked stream writer (writes directly to Downloads/WormsZone/)
    const saver = getAndroidSaver();
    if (
      saver &&
      typeof saver.openStream === 'function' &&
      typeof saver.writeStreamChunk === 'function' &&
      typeof saver.closeStream === 'function'
    ) {
      try {
        const openRes = saver.openStream(filename, mimeType);
        if (typeof openRes === 'string' && openRes.startsWith('OK:')) {
          const streamId = openRes.slice(3);
          return new ReplayBlobStreamWriter({
            backend: 'android-stream',
            maxBytes: 64 * 1024 * 1024, // Safe on disk — never held in RAM
            filename,
            mimeType,
            androidSaver: saver,
            androidStreamId: streamId,
          });
        }
      } catch {
        // Fall through to OPFS / Blob stream
      }
    }

    // 2. OPFS disk-backed FileSystemWritableFileStream (spills chunks to sandboxed storage, zero RAM growth)
    try {
      const storage = navigator?.storage as (StorageManager & {
        getDirectory?: () => Promise<OpfsDirHandle>;
      }) | undefined;
      if (storage && typeof storage.getDirectory === 'function') {
        const dir = await storage.getDirectory();
        const tempName = `wz-replay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.tmp`;
        const handle = await dir.getFileHandle(tempName, { create: true });
        if (typeof handle.createWritable === 'function') {
          const writable = await handle.createWritable();
          return new ReplayBlobStreamWriter({
            backend: 'opfs-stream',
            maxBytes: 64 * 1024 * 1024,
            filename,
            mimeType,
            opfsDir: dir,
            opfsTempName: tempName,
            opfsHandle: handle,
            opfsWritable: writable,
          });
        }
      }
    } catch {
      // OPFS unavailable (e.g. private browsing / restricted iframe) — fall through to Blob stream
    }

    // 3. Bounded Blob-stream fallback (keeps references compact & streams via ReadableStream)
    const lowRam = isMobileOrLowRam();
    return new ReplayBlobStreamWriter({
      backend: 'blob-stream',
      maxBytes: lowRam ? 18 * 1024 * 1024 : 48 * 1024 * 1024,
      filename,
      mimeType,
    });
  }

  /**
   * Queue an encoded Blob chunk to be flushed sequentially without blocking MediaRecorder.
   */
  enqueueChunk(chunk: Blob): void {
    if (this.closed || this.writeFailed || !chunk || chunk.size === 0) return;
    if (this.totalBytes + chunk.size > this.maxBytes) {
      this.hitCap = true;
      return;
    }
    this.totalBytes += chunk.size;

    if (this.backend === 'android-stream') {
      const saver = this.androidSaver;
      const streamId = this.androidStreamId;
      if (!saver || !streamId) return;
      this.writeQueue = this.writeQueue.then(async () => {
        if (this.closed || this.writeFailed) return;
        const ok = await pipeBlobIntoAndroidStream(saver, streamId, chunk);
        if (!ok) this.writeFailed = true;
      });
      return;
    }

    if (this.backend === 'opfs-stream') {
      const writable = this.opfsWritable;
      if (!writable) return;
      this.writeQueue = this.writeQueue.then(async () => {
        if (this.closed || this.writeFailed) return;
        try {
          await writable.write(chunk);
        } catch {
          this.writeFailed = true;
        }
      });
      return;
    }

    // Tier 3: Keep compact Blob references; consumed via ReadableStream at finalize()
    this.fallbackChunks.push(chunk);
  }

  async abort(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.fallbackChunks.length = 0;

    try {
      await this.writeQueue;
    } catch {
      // Ignore pending write error on abort
    }

    if (this.backend === 'android-stream' && this.androidSaver && this.androidStreamId) {
      try {
        this.androidSaver.abortStream?.(this.androidStreamId);
      } catch {
        // Ignore native abort errors
      }
      this.androidStreamId = null;
    }

    if (this.backend === 'opfs-stream') {
      try {
        if (this.opfsWritable?.abort) await this.opfsWritable.abort();
        else await this.opfsWritable?.close();
      } catch {
        // Ignore OPFS abort errors
      }
      this.cleanupOpfsFile();
    }
  }

  private cleanupOpfsFile(): void {
    const dir = this.opfsDir;
    const name = this.opfsTempName;
    this.opfsDir = null;
    this.opfsTempName = null;
    this.opfsHandle = null;
    this.opfsWritable = null;
    if (dir && name && typeof dir.removeEntry === 'function') {
      dir.removeEntry(name).catch(() => {
        // Ignore cleanup failure
      });
    }
  }

  /**
   * Flush all pending streamed chunks and initiate the device download.
   */
  async finalize(): Promise<ReplayStreamResult> {
    await this.writeQueue;
    if (this.closed) {
      return { ok: false, location: 'cancelled', totalBytes: this.totalBytes, backend: this.backend };
    }
    this.closed = true;

    if (this.writeFailed || this.totalBytes < 200) {
      if (this.backend === 'android-stream' && this.androidSaver && this.androidStreamId) {
        try {
          this.androidSaver.abortStream?.(this.androidStreamId);
        } catch {
          // Ignore
        }
      }
      if (this.backend === 'opfs-stream') {
        try {
          await this.opfsWritable?.close();
        } catch {
          // Ignore
        }
        this.cleanupOpfsFile();
      }
      this.fallbackChunks.length = 0;
      return {
        ok: false,
        location: this.totalBytes < 200 ? 'empty' : 'failed',
        totalBytes: this.totalBytes,
        backend: this.backend,
      };
    }

    // Tier 1: Finalize native Android file stream (already written to Downloads/WormsZone/)
    if (this.backend === 'android-stream' && this.androidSaver && this.androidStreamId) {
      try {
        const res = this.androidSaver.closeStream?.(this.androidStreamId) ?? 'ERR:close';
        this.androidStreamId = null;
        if (typeof res === 'string' && res.startsWith('OK:')) {
          return {
            ok: true,
            location: res.slice(3),
            totalBytes: this.totalBytes,
            backend: this.backend,
          };
        }
      } catch {
        // Fall through to error
      }
      return { ok: false, location: 'failed', totalBytes: this.totalBytes, backend: this.backend };
    }

    // Tier 2: Close OPFS writable and stream directly from the disk-backed File/Blob handle
    if (this.backend === 'opfs-stream' && this.opfsWritable && this.opfsHandle) {
      try {
        await this.opfsWritable.close();
        this.opfsWritable = null;
        const diskFile = await this.opfsHandle.getFile();
        const typedBlob =
          diskFile.type === this.mimeType
            ? diskFile
            : diskFile.slice(0, diskFile.size, this.mimeType);
        const saved = await triggerBlobDownload(typedBlob, this.filename, this.mimeType, () =>
          this.cleanupOpfsFile()
        );
        return {
          ok: saved.ok,
          location: saved.location,
          totalBytes: diskFile.size,
          backend: this.backend,
        };
      } catch {
        this.cleanupOpfsFile();
        return { ok: false, location: 'failed', totalBytes: this.totalBytes, backend: this.backend };
      }
    }

    // Tier 3: Stream queued Blob slices through ReadableStream -> Response.blob() (releases chunks as read)
    const pending = this.fallbackChunks;
    this.fallbackChunks = [];

    let finalBlob: Blob;
    if (typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined') {
      let idx = 0;
      const readable = new ReadableStream<Uint8Array>({
        async pull(controller) {
          while (idx < pending.length) {
            const nextChunk = pending[idx];
            // Release reference immediately so GC can reclaim each chunk as it streams
            pending[idx] = undefined as unknown as Blob;
            idx++;
            if (!nextChunk || nextChunk.size === 0) continue;
            const buf = await nextChunk.arrayBuffer();
            controller.enqueue(new Uint8Array(buf));
            return;
          }
          controller.close();
        },
        cancel() {
          pending.length = 0;
        },
      });
      finalBlob = await new Response(readable, {
        headers: { 'Content-Type': this.mimeType },
      }).blob();
    } else {
      finalBlob = new Blob(pending, { type: this.mimeType });
      pending.length = 0;
    }

    const saved = await saveBlobViaStream(finalBlob, this.filename, this.mimeType);
    return {
      ok: saved.ok,
      location: saved.location,
      totalBytes: finalBlob.size,
      backend: this.backend,
    };
  }
}

/**
 * Saves an existing Blob (such as a PNG snapshot or streamed fallback Blob)
 * using the chunked Android stream bridge when present, never converting the whole Blob to base64 at once.
 */
export async function saveBlobViaStream(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<{ ok: boolean; location: string }> {
  const saver = getAndroidSaver();

  // 1a. Prefer chunked streaming on Android APK
  if (
    saver &&
    typeof saver.openStream === 'function' &&
    typeof saver.writeStreamChunk === 'function' &&
    typeof saver.closeStream === 'function'
  ) {
    let streamId: string | null = null;
    try {
      const openRes = saver.openStream(filename, mimeType);
      if (typeof openRes === 'string' && openRes.startsWith('OK:')) {
        streamId = openRes.slice(3);
        const wrote = await pipeBlobIntoAndroidStream(saver, streamId, blob);
        if (wrote) {
          const closeRes = saver.closeStream(streamId);
          streamId = null;
          if (typeof closeRes === 'string' && closeRes.startsWith('OK:')) {
            return { ok: true, location: closeRes.slice(3) };
          }
        }
      }
    } catch {
      // Fall through to legacy bridge / browser download
    } finally {
      if (streamId) {
        try {
          saver.abortStream?.(streamId);
        } catch {
          // Ignore
        }
      }
    }
  }

  // 1b. Legacy single-shot Android bridge fallback (for small files <= 8 MB only to avoid OOM)
  if (saver && typeof saver.saveBase64File === 'function' && blob.size <= 8 * 1024 * 1024) {
    try {
      const b64 = await blobSliceToBase64(blob);
      const res = saver.saveBase64File(b64, filename, mimeType);
      if (typeof res === 'string' && res.startsWith('OK:')) {
        return { ok: true, location: res.slice(3) };
      }
    } catch {
      // Fall through
    }
  }

  // 2. Web Share / Blob object-URL download
  return triggerBlobDownload(blob, filename, mimeType);
}
