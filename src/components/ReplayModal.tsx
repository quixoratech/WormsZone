import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../game/audio';
import type { ReplayFrame, ReplayRecording, ReplayWormFrame } from '../game/replayBuffer';
import {
  isMobileOrLowRam,
  ReplayBlobStreamWriter,
  saveBlobViaStream,
} from '../game/replayStream';
import {
  drawWormFace,
  getFloorPatternTile,
  getSprites,
  getWormSegmentStamps,
} from '../game/sprites';
import { CloseOrangeButton, KettlebellIcon } from './Icons';

interface ReplayModalProps {
  recording: ReplayRecording;
  isRotated: boolean;
  onClose: () => void;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function formatClipTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function findReplayFramePair(
  frames: ReplayFrame[],
  firstT: number,
  relSec: number
): { a: ReplayFrame; b: ReplayFrame; alpha: number } {
  const targetT = firstT + relSec;
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= targetT) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = b.t - a.t;
  const alpha = span > 0.0001 ? Math.max(0, Math.min(1, (targetT - a.t) / span)) : 0;
  return { a, b, alpha };
}



function pickBestVideoMime(preferLight: boolean): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  // On Android/mobile, prefer hardware-friendly VP8 or baseline H.264 — avoid heavy software VP9 OOM crashes
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = preferLight
    ? [
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm', ext: 'webm' },
      ]
    : [
        { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mimeType: 'video/mp4', ext: 'mp4' },
        { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
        { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
        { mimeType: 'video/webm', ext: 'webm' },
      ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    } catch {
      // Ignore probe error on older WebViews
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function makeTimestampSlug(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}



interface ReplayRenderResources {
  floorPattern: CanvasPattern | null;
  sprites: ReturnType<typeof getSprites>;
  foodSprites: HTMLCanvasElement[];
  halfWorld: number;
  firstT: number;
  bMap: Map<string, ReplayWormFrame>;
}

function drawReplayWorm(
  ctx: CanvasRenderingContext2D,
  recording: ReplayRecording,
  wa: ReplayWormFrame,
  wb: ReplayWormFrame | undefined,
  alpha: number,
  clockSec: number
): void {
  const style = recording.styles[wa.id];
  if (!style) return;

  const stamps = getWormSegmentStamps(
    `${style.skinId}_${style.primary}_${style.secondary}_${style.pattern}`,
    style.primary,
    style.secondary,
    style.accent,
    style.pattern
  );

  const ptsA = wa.pts;
  const ptsB = wb && wb.pts.length === ptsA.length ? wb.pts : null;
  const segCount = Math.floor(ptsA.length / 2);
  if (segCount === 0) return;

  const r = wb ? lerp(wa.r, wb.r, alpha) : wa.r;
  const angle = wb ? lerpAngle(wa.a, wb.a, alpha) : wa.a;
  const drawD = r * 2.46;

  const prevAlpha = ctx.globalAlpha;
  if (wa.sh) {
    ctx.globalAlpha = 0.65 + Math.sin(clockSec * 16) * 0.2;
  }

  if (style.hasAura) {
    const auraR = r * (1.42 + Math.sin(clockSec * 5) * 0.08);
    ctx.save();
    ctx.globalAlpha = wa.sh ? 0.14 : 0.2;
    ctx.fillStyle = style.accent || '#ffe838';
    for (let i = segCount - 1; i >= 0; i -= 3) {
      const px = ptsB ? lerp(ptsA[i * 2], ptsB[i * 2], alpha) : ptsA[i * 2];
      const py = ptsB ? lerp(ptsA[i * 2 + 1], ptsB[i * 2 + 1], alpha) : ptsA[i * 2 + 1];
      ctx.beginPath();
      ctx.arc(px, py, auraR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Body tail -> head
  for (let i = segCount - 1; i >= 0; i--) {
    const px = ptsB ? lerp(ptsA[i * 2], ptsB[i * 2], alpha) : ptsA[i * 2];
    const py = ptsB ? lerp(ptsA[i * 2 + 1], ptsB[i * 2 + 1], alpha) : ptsA[i * 2 + 1];
    const scale = i > segCount - 5 ? 0.68 + ((segCount - 1 - i) / 4) * 0.32 : 1;
    const d = drawD * scale;
    ctx.drawImage(stamps[i & 3], px - d / 2, py - d / 2, d, d);

    if (wa.b && i % 3 === 0) {
      const pulse = Math.sin(clockSec * 14 - i * 0.55);
      if (pulse > 0.35) {
        ctx.fillStyle = 'rgba(255, 245, 180, 0.26)';
        ctx.beginPath();
        ctx.arc(px, py, r * scale * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Head face
  const hx = ptsB ? lerp(ptsA[0], ptsB[0], alpha) : ptsA[0];
  const hy = ptsB ? lerp(ptsA[1], ptsB[1], alpha) : ptsA[1];
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  drawWormFace(ctx, r, style.eyeStyle, style.mouthStyle, style.accent, style.accessory, 0, 0);
  ctx.restore();

  if (!style.isPlayer) {
    ctx.font = '800 12px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillText(style.name, hx + 1, hy - r - 11);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(style.name, hx, hy - r - 12);
  }

  ctx.globalAlpha = prevAlpha;
}

function renderReplayFrame(
  ctx: CanvasRenderingContext2D,
  recording: ReplayRecording,
  res: ReplayRenderResources,
  relSec: number,
  viewW: number,
  viewH: number,
  dpr: number,
  includeWatermark: boolean
): ReplayFrame {
  const { a, b, alpha } = findReplayFramePair(recording.frames, res.firstT, relSec);
  const camX = lerp(a.camX, b.camX, alpha);
  const camY = lerp(a.camY, b.camY, alpha);
  const camZoom = lerp(a.camZoom, b.camZoom, alpha) * (includeWatermark ? viewW / 960 : 1);
  const clockSec = res.firstT + relSec;

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#09162e';
  ctx.fillRect(0, 0, viewW, viewH);

  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-camX, -camY);

  if (res.floorPattern) {
    ctx.fillStyle = res.floorPattern;
    ctx.fillRect(-res.halfWorld, -res.halfWorld, recording.worldSize, recording.worldSize);
  }

  ctx.strokeStyle = '#ff3864';
  ctx.lineWidth = 10;
  ctx.strokeRect(-res.halfWorld, -res.halfWorld, recording.worldSize, recording.worldSize);

  for (let i = 0; i < recording.obstacles.length; i++) {
    const o = recording.obstacles[i];
    const img = o.kind === 'rock' ? res.sprites.rockObstacle : res.sprites.logObstacle;
    const size = o.radius * 2.5;
    ctx.drawImage(img, o.x - size / 2, o.y - size / 2, size, size);
  }

  for (let i = 0; i < a.foods.length; i++) {
    const f = a.foods[i];
    const bob = Math.sin(clockSec * 3.2 + i) * 1.6;
    const img = f.c ? res.sprites.coin : res.foodSprites[f.si % res.foodSprites.length];
    ctx.drawImage(img, f.x - f.s / 2, f.y - f.s / 2 + bob, f.s, f.s);
  }

  res.bMap.clear();
  for (let i = 0; i < b.worms.length; i++) res.bMap.set(b.worms[i].id, b.worms[i]);

  let playerWorm: ReplayWormFrame | null = null;
  for (let i = 0; i < a.worms.length; i++) {
    const w = a.worms[i];
    if (recording.styles[w.id]?.isPlayer) {
      playerWorm = w;
      continue;
    }
    drawReplayWorm(ctx, recording, w, res.bMap.get(w.id), alpha, clockSec);
  }
  if (playerWorm) {
    drawReplayWorm(ctx, recording, playerWorm, res.bMap.get(playerWorm.id), alpha, clockSec);
  }

  ctx.restore();

  // Crisp HUD watermark baked into exported HD video / PNG
  if (includeWatermark) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Top-left live score & KO chip
    ctx.fillStyle = 'rgba(7, 19, 46, 0.82)';
    ctx.strokeStyle = 'rgba(255, 232, 56, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(22, 20, 224, 46, 14);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 20px Nunito, sans-serif';
    ctx.fillStyle = '#ffe838';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`MASS ${a.score.toLocaleString()}`, 38, 43);

    if (a.kills > 0) {
      ctx.fillStyle = '#7cf3ff';
      ctx.font = '900 17px Nunito, sans-serif';
      ctx.fillText(`KO ${a.kills}`, 182, 43);
    }

    // Bottom-right subtle brand badge
    ctx.fillStyle = 'rgba(7, 19, 46, 0.72)';
    ctx.strokeStyle = 'rgba(120, 184, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(viewW - 244, viewH - 52, 222, 34, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 13px "Hind Siliguri", Fredoka, Nunito, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('কিরে ফকিন্নি, ডিম ? 🥹 · HD', viewW - 133, viewH - 35);

    ctx.restore();
  }

  return a;
}

export function ReplayModal({ recording, isRotated, onClose }: ReplayModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.5 | 1 | 2>(1);
  const [progressSec, setProgressSec] = useState(0);
  const [hudStats, setHudStats] = useState(() => ({
    score: recording.frames[0]?.score ?? 0,
    kills: recording.frames[0]?.kills ?? 0,
  }));

  const [exportState, setExportState] = useState<'idle' | 'rendering' | 'done' | 'error'>('idle');
  const [exportPct, setExportPct] = useState(0);
  const [exportMsg, setExportMsg] = useState('');
  const [exportQuality, setExportQuality] = useState<'720p' | '1080p'>('720p');
  const cancelExportRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamWriterRef = useRef<ReplayBlobStreamWriter | null>(null);

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const elapsedRef = useRef(0);
  const isRotatedRef = useRef(isRotated);
  isRotatedRef.current = isRotated;
  const isExportingRef = useRef(false);

  const totalSec = recording.durationSec;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx =
      canvas.getContext('2d', { alpha: false }) ||
      canvas.getContext('2d');
    if (!ctx) return;

    const tile = getFloorPatternTile(recording.arenaTheme);
    const sprites = getSprites();
    const res: ReplayRenderResources = {
      floorPattern: ctx.createPattern(tile, 'repeat'),
      sprites,
      foodSprites: sprites.foods[recording.foodTheme] || sprites.foods.classic,
      halfWorld: recording.worldSize / 2,
      firstT: recording.frames[0]?.t ?? 0,
      bMap: new Map<string, ReplayWormFrame>(),
    };

    let viewW = 960;
    let viewH = 540;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    const resize = () => {
      if (isRotatedRef.current) {
        viewW = Math.max(320, Math.floor(window.innerHeight));
        viewH = Math.max(240, Math.floor(window.innerWidth));
      } else {
        const rect = canvas.parentElement?.getBoundingClientRect();
        viewW = Math.max(320, Math.floor(rect?.width || window.innerWidth));
        viewH = Math.max(240, Math.floor(rect?.height || window.innerHeight));
      }
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTs = performance.now();
    let uiAccum = 0;

    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!isExportingRef.current && playingRef.current) {
        elapsedRef.current += dt * speedRef.current;
        if (elapsedRef.current >= totalSec) {
          elapsedRef.current = totalSec;
          playingRef.current = false;
          setPlaying(false);
          setProgressSec(totalSec);
        }
      }

      if (!isExportingRef.current) {
        const curFrame = renderReplayFrame(
          ctx,
          recording,
          res,
          elapsedRef.current,
          viewW,
          viewH,
          dpr,
          false
        );

        uiAccum += dt;
        if (uiAccum >= 0.08) {
          uiAccum = 0;
          setProgressSec(elapsedRef.current);
          setHudStats({ score: curFrame.score, kills: curFrame.kills });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    renderReplayFrame(ctx, recording, res, 0, viewW, viewH, dpr, false);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      cancelExportRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore cleanup stop errors
        }
      }
      if (streamWriterRef.current) {
        void streamWriterRef.current.abort();
        streamWriterRef.current = null;
      }
    };
  }, [recording, totalSec, isRotated]);

  const handleDownloadSnapshot = () => {
    soundEngine.playClick();
    const mobile = isMobileOrLowRam();
    const outW = mobile ? 1280 : exportQuality === '1080p' ? 1920 : 1280;
    const outH = mobile ? 720 : exportQuality === '1080p' ? 1080 : 720;
    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d', { alpha: false }) || off.getContext('2d');
    if (!octx) {
      off.width = 0;
      off.height = 0;
      return;
    }

    try {
      const tile = getFloorPatternTile(recording.arenaTheme);
      const sprites = getSprites();
      const res: ReplayRenderResources = {
        floorPattern: octx.createPattern(tile, 'repeat'),
        sprites,
        foodSprites: sprites.foods[recording.foodTheme] || sprites.foods.classic,
        halfWorld: recording.worldSize / 2,
        firstT: recording.frames[0]?.t ?? 0,
        bMap: new Map<string, ReplayWormFrame>(),
      };

      renderReplayFrame(octx, recording, res, elapsedRef.current, outW, outH, 1, true);
      off.toBlob(
        async (blob) => {
          off.width = 0;
          off.height = 0;
          if (!blob) {
            setExportState('error');
            setExportMsg('Could not capture photo on this device.');
            return;
          }
          const filename = `wormszone-moment-${makeTimestampSlug()}.png`;
          const saved = await saveBlobViaStream(blob, filename, 'image/png');
          if (saved.ok) {
            setExportState('done');
            setExportMsg(`Saved HD photo (${saved.location})`);
            window.setTimeout(() => setExportState('idle'), 3000);
          } else if (saved.location === 'cancelled') {
            setExportState('idle');
          } else {
            setExportState('error');
            setExportMsg('Could not save photo — check storage permission.');
          }
        },
        'image/png',
        0.95
      );
    } catch {
      off.width = 0;
      off.height = 0;
      setExportState('error');
      setExportMsg('Photo capture ran out of memory on this device.');
    }
  };

  const handleDownloadVideo = async () => {
    if (exportState === 'rendering') return;
    soundEngine.playClick();

    const mobile = isMobileOrLowRam();
    const format = pickBestVideoMime(mobile);
    const off = document.createElement('canvas');

    // Crash-proof mobile sizing: avoids OOM kills on 2-4GB RAM Android WebViews
    const outW = mobile
      ? exportQuality === '1080p'
        ? 960
        : 854
      : exportQuality === '1080p'
        ? 1920
        : 1280;
    const outH = mobile
      ? exportQuality === '1080p'
        ? 540
        : 480
      : exportQuality === '1080p'
        ? 1080
        : 720;
    const fps = mobile ? 20 : 30;
    const bitrate = mobile
      ? exportQuality === '1080p'
        ? 1_600_000
        : 1_100_000
      : exportQuality === '1080p'
        ? 5_500_000
        : 3_600_000;
    const qualityTag = mobile ? (exportQuality === '1080p' ? '540p' : '480p') : exportQuality;

    const releaseCanvas = () => {
      try {
        off.width = 0;
        off.height = 0;
      } catch {
        // Ignore cleanup errors
      }
    };

    const supportsStream = typeof off.captureStream === 'function';
    if (!format || !supportsStream) {
      releaseCanvas();
      setExportState('error');
      setExportMsg('Video recording unsupported in this WebView — tap HD Photo instead!');
      return;
    }

    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d', { alpha: false }) || off.getContext('2d');
    if (!octx) {
      releaseCanvas();
      setExportState('error');
      setExportMsg('Could not allocate video encoder canvas.');
      return;
    }

    let stream: MediaStream | null = null;
    let writer: ReplayBlobStreamWriter | null = null;
    try {
      const tile = getFloorPatternTile(recording.arenaTheme);
      const sprites = getSprites();
      const res: ReplayRenderResources = {
        floorPattern: octx.createPattern(tile, 'repeat'),
        sprites,
        foodSprites: sprites.foods[recording.foodTheme] || sprites.foods.classic,
        halfWorld: recording.worldSize / 2,
        firstT: recording.frames[0]?.t ?? 0,
        bMap: new Map<string, ReplayWormFrame>(),
      };

      const mimeOut = format.mimeType || 'video/webm';
      const filename = `wormszone-replay-${qualityTag}-${makeTimestampSlug()}.${format.ext}`;

      cancelExportRef.current = false;
      isExportingRef.current = true;
      setPlaying(false);
      setExportState('rendering');
      setExportPct(0);
      setExportMsg(`Streaming ${qualityTag} ${fps}fps video...`);

      writer = await ReplayBlobStreamWriter.create(filename, mimeOut);
      streamWriterRef.current = writer;

      stream = off.captureStream(fps);

      let recorder: MediaRecorder;
      try {
        recorder = format.mimeType
          ? new MediaRecorder(stream, {
              mimeType: format.mimeType,
              videoBitsPerSecond: bitrate,
            })
          : new MediaRecorder(stream, { videoBitsPerSecond: bitrate });
      } catch {
        try {
          recorder = new MediaRecorder(stream);
        } catch {
          await writer.abort();
          streamWriterRef.current = null;
          writer = null;
          isExportingRef.current = false;
          setExportState('error');
          setExportMsg('Phone WebView blocked video encoder — try HD Photo!');
          return;
        }
      }

      recorderRef.current = recorder;
      const activeWriter = writer;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          activeWriter.enqueueChunk(ev.data);
        }
      };

      const finishedPromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => resolve();
      });

      // Paint frame 0 before starting capture so there is never a blank intro frame
      renderReplayFrame(octx, recording, res, 0, outW, outH, 1, true);
      // Small 400ms timeslice flushes compact Blob chunks immediately to the stream sink
      recorder.start(400);

      const startWall = performance.now();
      const isDiskStreamed = writer.backend !== 'blob-stream';
      const clipDuration = Math.max(
        0.5,
        Math.min(isDiskStreamed ? 120 : mobile ? 30 : 60, totalSec)
      );
      const frameIntervalMs = 1000 / fps;
      let lastPaint = startWall;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          if (cancelExportRef.current || activeWriter.hitCap) {
            resolve();
            return;
          }
          const elapsed = (now - startWall) / 1000;
          if (now - lastPaint >= frameIntervalMs) {
            lastPaint = now;
            const t = Math.min(clipDuration, elapsed);
            renderReplayFrame(octx, recording, res, t, outW, outH, 1, true);
            const pct = Math.min(99, Math.round((t / clipDuration) * 100));
            setExportPct(pct);
          }

          if (elapsed >= clipDuration + 0.1) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors
        }
      }
      stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
      await finishedPromise;

      recorderRef.current = null;
      isExportingRef.current = false;

      if (cancelExportRef.current) {
        await writer.abort();
        streamWriterRef.current = null;
        writer = null;
        setExportState('idle');
        setExportMsg('');
        return;
      }

      setExportPct(100);
      setExportMsg('Finalizing streamed video...');

      const saved = await writer.finalize();
      streamWriterRef.current = null;
      writer = null;

      if (saved.location === 'empty') {
        setExportState('error');
        setExportMsg('Video file was empty on this device — try HD Photo!');
        return;
      }

      const sizeMb = (saved.totalBytes / (1024 * 1024)).toFixed(1);

      if (saved.ok) {
        setExportState('done');
        setExportMsg(`Saved ${qualityTag} (${sizeMb} MB) → ${saved.location}`);
        soundEngine.playChest();
        window.setTimeout(() => setExportState('idle'), 4000);
      } else if (saved.location === 'cancelled') {
        setExportState('idle');
        setExportMsg('');
      } else {
        setExportState('error');
        setExportMsg('Could not save video — try HD Photo instead!');
      }
    } catch {
      recorderRef.current = null;
      isExportingRef.current = false;
      if (writer) {
        await writer.abort().catch(() => {});
        streamWriterRef.current = null;
      }
      setExportState('error');
      setExportMsg('Video export stopped safely to protect memory — try HD Photo!');
    } finally {
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      releaseCanvas();
    }
  };

  const handleCancelExport = () => {
    soundEngine.playClick();
    cancelExportRef.current = true;
    isExportingRef.current = false;
    setExportState('idle');
  };

  const handleScrub = (val: number) => {
    const clamped = Math.max(0, Math.min(totalSec, val));
    elapsedRef.current = clamped;
    setProgressSec(clamped);
  };

  const handleTogglePlay = () => {
    soundEngine.playClick();
    if (!playing && elapsedRef.current >= totalSec - 0.05) {
      elapsedRef.current = 0;
      setProgressSec(0);
    }
    setPlaying((p) => !p);
  };

  const handleRestartClip = () => {
    soundEngine.playClick();
    elapsedRef.current = 0;
    setProgressSec(0);
    setPlaying(true);
  };

  const handleCycleSpeed = () => {
    soundEngine.playClick();
    setSpeed((prev) => (prev === 1 ? 2 : prev === 2 ? 0.5 : 1));
  };

  const handleToggleQuality = () => {
    soundEngine.playClick();
    setExportQuality((q) => (q === '720p' ? '1080p' : '720p'));
  };

  return (
    <div className="wz-modal-pop absolute inset-0 z-[60] bg-[#050d26] overflow-hidden select-none">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Top Overlay: Replay badge + live mass/KO + Close */}
      <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#081533]/88 border-2 border-[#ff5268] rounded-xl px-3 py-1 shadow-lg">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff3b52] wz-pulse-glow" />
            <span className="font-display text-xs sm:text-sm font-bold text-white tracking-wider uppercase">
              Replay · Last {Math.round(totalSec)}s
            </span>
          </div>
          <div className="flex items-center gap-1.5 bg-[#081533]/85 border border-white/20 rounded-xl px-2.5 py-1 text-xs font-black text-[#ffe838] tabular-nums">
            <KettlebellIcon size={16} />
            <span>{hudStats.score.toLocaleString()}</span>
            {hudStats.kills > 0 && (
              <span className="ml-1 text-[#7cf3ff]">⚔️ {hudStats.kills}</span>
            )}
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleQuality}
            disabled={exportState === 'rendering'}
            title="Switch download video resolution"
            className="bg-[#0d224f]/92 border-2 border-[#6ba6ff]/70 rounded-xl px-2.5 h-9 text-[11px] font-black text-[#ffe838] tracking-wide cursor-pointer disabled:opacity-50"
          >
            {exportQuality === '1080p' ? 'FULL HD 1080p' : 'HD 720p'}
          </button>
          <CloseOrangeButton onClick={onClose} />
        </div>
      </div>

      {/* Rendering HD Video Progress Overlay */}
      {exportState === 'rendering' && (
        <div className="absolute inset-0 z-20 bg-[#040b20]/82 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0f2454] border-2 border-[#64a8ff] rounded-2xl p-4 text-center shadow-2xl">
            <div className="text-2xl mb-1">🎬</div>
            <div className="font-display text-lg font-bold text-[#ffe838]">
              Saving {exportQuality} Replay...
            </div>
            <div className="text-[11px] text-white/80 font-bold mt-0.5 mb-3">
              {exportMsg} Keep this screen open ({Math.max(1, Math.ceil(totalSec * (1 - exportPct / 100)))}s left)
            </div>
            <div className="w-full h-3.5 rounded-full bg-[#061029] border border-white/20 overflow-hidden mb-1.5">
              <div
                className="h-full bg-gradient-to-r from-[#22e554] via-[#7ef9ff] to-[#ffe838] transition-[width] duration-150"
                style={{ width: `${exportPct}%` }}
              />
            </div>
            <div className="text-xs font-black text-white tabular-nums mb-3">{exportPct}%</div>
            <button
              type="button"
              onClick={handleCancelExport}
              className="wz-btn-orange px-4 py-1.5 rounded-xl text-xs font-black text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Done / Error Toast Banner */}
      {(exportState === 'done' || exportState === 'error') && exportMsg && (
        <div
          className={`absolute top-14 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl border-2 text-xs font-black shadow-xl flex items-center gap-2 ${
            exportState === 'done'
              ? 'bg-[#0b3822]/95 border-[#4dff88] text-[#d8ffea]'
              : 'bg-[#3d1120]/95 border-[#ff5268] text-white'
          }`}
        >
          <span>{exportState === 'done' ? '✅' : '⚠️'}</span>
          <span>{exportMsg}</span>
          {exportState === 'error' && (
            <button
              type="button"
              onClick={handleDownloadSnapshot}
              className="ml-1 wz-btn-green px-2.5 py-1 rounded-lg text-[10px] text-white cursor-pointer"
            >
              HD Photo
            </button>
          )}
        </div>
      )}

      {/* Bottom Compact Playback + HD Download Controls */}
      <div className="absolute bottom-2.5 left-3 right-3 max-w-3xl mx-auto bg-[#081533]/92 border-2 border-[#6ba6ff]/65 rounded-2xl px-2.5 sm:px-3 py-2 flex items-center gap-2 shadow-2xl">
        <button
          type="button"
          onClick={handleTogglePlay}
          disabled={exportState === 'rendering'}
          aria-label={playing ? 'Pause replay' : 'Play replay'}
          className="wz-btn-green w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 cursor-pointer disabled:opacity-50"
        >
          {playing ? '❚❚' : '▶'}
        </button>

        <button
          type="button"
          onClick={handleRestartClip}
          disabled={exportState === 'rendering'}
          aria-label="Restart replay"
          className="wz-btn-blue w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-base shrink-0 cursor-pointer disabled:opacity-50"
        >
          ↺
        </button>

        <span className="text-[11px] font-black text-white tabular-nums w-8 text-right shrink-0">
          {formatClipTime(progressSec)}
        </span>

        <input
          type="range"
          min={0}
          max={totalSec}
          step={0.05}
          value={progressSec}
          disabled={exportState === 'rendering'}
          onChange={(e) => handleScrub(Number(e.target.value))}
          aria-label="Replay timeline"
          className="flex-1 accent-[#ffe838] h-2 cursor-pointer min-w-[60px]"
        />

        <span className="text-[11px] font-black text-white/75 tabular-nums w-8 shrink-0">
          {formatClipTime(totalSec)}
        </span>

        <button
          type="button"
          onClick={handleCycleSpeed}
          disabled={exportState === 'rendering'}
          className="wz-btn-orange px-2 h-8 rounded-lg text-[11px] font-black text-white tabular-nums shrink-0 cursor-pointer disabled:opacity-50"
        >
          {speed}×
        </button>

        <button
          type="button"
          onClick={handleDownloadSnapshot}
          disabled={exportState === 'rendering'}
          title="Save current frame as HD PNG photo"
          className="wz-btn-blue px-2 h-9 rounded-xl text-[11px] font-black text-white shrink-0 cursor-pointer hidden sm:flex items-center gap-1 disabled:opacity-50"
        >
          <span>📷</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadVideo}
          disabled={exportState === 'rendering'}
          className="wz-btn-green px-3 h-9 rounded-xl text-[11px] sm:text-xs font-black text-white shrink-0 cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
        >
          <span>⬇</span>
          <span>Save HD</span>
        </button>
      </div>
    </div>
  );
}
