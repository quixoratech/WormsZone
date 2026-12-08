import type { ArenaThemeId } from './types';
import { getFloorPatternTile } from './sprites';

/**
 * Lightweight single-canvas rendering helper tuned for entry-level Android GPUs
 * (PowerVR GE8320, Unisoc/Mali, 512MB-3GB RAM, Android 5+).
 *
 * Uses a single tiny cached 256x256 offscreen floor tile pattern (zero full-screen
 * double-blit overhead or extra multi-megabyte VRAM back-buffers) plus direct
 * adaptive resolution scaling on the display canvas if FPS drops.
 */
export class OffscreenRenderBuffer {
  private displayCanvas: HTMLCanvasElement;
  private displayCtx: CanvasRenderingContext2D;

  private floorPattern: CanvasPattern | null = null;
  private cachedThemeId: ArenaThemeId | null = null;

  private viewW = 960;
  private viewH = 540;
  private baseDpr = 1;
  private adaptiveScale = 1;
  private lowPerfMode = false;
  private antiAliasing = true;

  // Hysteresis counters so adaptive resolution never flickers rapidly
  private lowFpsStreak = 0;
  private highFpsStreak = 0;

  constructor(displayCanvas: HTMLCanvasElement, displayCtx: CanvasRenderingContext2D) {
    this.displayCanvas = displayCanvas;
    this.displayCtx = displayCtx;
  }

  get context(): CanvasRenderingContext2D {
    return this.displayCtx;
  }

  get effectiveScale(): number {
    return this.baseDpr * this.adaptiveScale;
  }

  get resolutionFactor(): number {
    return this.adaptiveScale;
  }

  configure(
    viewW: number,
    viewH: number,
    baseDpr: number,
    lowPerfMode: boolean,
    antiAliasing?: boolean
  ): void {
    this.viewW = Math.max(1, Math.floor(viewW));
    this.viewH = Math.max(1, Math.floor(viewH));
    this.baseDpr = Math.max(0.5, baseDpr);
    this.lowPerfMode = lowPerfMode;
    this.antiAliasing = antiAliasing !== undefined ? antiAliasing : !lowPerfMode;
    this.syncDimensions();
  }

  private syncDimensions(): void {
    const scale = this.effectiveScale;
    const dispW = Math.max(1, Math.floor(this.viewW * scale));
    const dispH = Math.max(1, Math.floor(this.viewH * scale));
    if (this.displayCanvas.width !== dispW || this.displayCanvas.height !== dispH) {
      this.displayCanvas.width = dispW;
      this.displayCanvas.height = dispH;
    }
    this.displayCanvas.style.width = `${this.viewW}px`;
    this.displayCanvas.style.height = `${this.viewH}px`;

    // Use high-quality smoothing when Anti-Aliasing is enabled on capable devices; keep OFF on low-perf
    try {
      const smooth = this.antiAliasing && !this.lowPerfMode && this.adaptiveScale >= 0.85;
      this.displayCtx.imageSmoothingEnabled = smooth;
      this.displayCtx.imageSmoothingQuality = smooth ? 'high' : 'low';
    } catch {
      // Older Android WebViews may not expose imageSmoothingQuality
    }
  }

  /**
   * Feeds a 0.5s windowed FPS reading to smoothly adapt canvas backing resolution
   * on struggling phones without allocating any extra full-screen bitmap.
   * Returns true if resolution changed.
   */
  reportWindowFps(fps: number): boolean {
    if (fps < 30) {
      this.lowFpsStreak += fps < 18 ? 2 : 1;
      this.highFpsStreak = 0;
      if (this.lowFpsStreak >= 2) {
        this.lowFpsStreak = 0;
        const steps = [1, 0.85, 0.72, 0.6, 0.52];
        let next = this.adaptiveScale;
        for (let i = 0; i < steps.length; i++) {
          if (steps[i] < this.adaptiveScale - 0.01) {
            next = steps[i];
            break;
          }
        }
        if (next < this.adaptiveScale) {
          this.adaptiveScale = next;
          this.syncDimensions();
          return true;
        }
      }
    } else if (fps >= 52) {
      this.highFpsStreak++;
      this.lowFpsStreak = 0;
      if (this.highFpsStreak >= 6) {
        this.highFpsStreak = 0;
        const steps = [0.52, 0.6, 0.72, 0.85, 1];
        let next = this.adaptiveScale;
        for (let i = 0; i < steps.length; i++) {
          if (steps[i] > this.adaptiveScale + 0.01) {
            next = steps[i];
            break;
          }
        }
        if (next > this.adaptiveScale) {
          this.adaptiveScale = next;
          this.syncDimensions();
          return true;
        }
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }
    return false;
  }

  /** Resets adaptive resolution scaling back to 1.0x when the user explicitly changes graphics settings. */
  resetAdaptiveScale(): void {
    this.adaptiveScale = 1;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.syncDimensions();
  }

  /** Caches the repeating CanvasPattern backed by the tiny 256x256 offscreen sprite tile. */
  prepareFloorTheme(themeId: ArenaThemeId): void {
    if (this.cachedThemeId === themeId && this.floorPattern) return;
    this.cachedThemeId = themeId;
    try {
      const tile = getFloorPatternTile(themeId);
      this.floorPattern = this.displayCtx.createPattern(tile, 'repeat');
    } catch {
      this.floorPattern = null;
    }
  }

  /** Fills only the visible world intersection; falls back to fast solid fill on ultra-low FPS GPUs. */
  blitFloor(
    ctx: CanvasRenderingContext2D,
    fx0: number,
    fy0: number,
    fx1: number,
    fy1: number,
    fallbackColor = '#134c88'
  ): void {
    if (fx1 <= fx0 || fy1 <= fy0) return;
    // On software / overloaded tile GPUs (adaptiveScale <= 0.62), scaled CanvasPattern
    // resampling consumes 40-60% of frame time; fast solid fill restores smooth FPS.
    ctx.fillStyle = this.adaptiveScale <= 0.62 ? fallbackColor : this.floorPattern || fallbackColor;
    ctx.fillRect(fx0, fy0, fx1 - fx0, fy1 - fy0);
  }

  /** Prepares the display canvas transform and clears outer void. */
  beginFrame(voidColor = '#09162e'): CanvasRenderingContext2D {
    const ctx = this.displayCtx;
    const scale = this.effectiveScale;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = voidColor;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    return ctx;
  }

  /** Restores canvas state at end of frame (zero extra full-screen blit copy!). */
  present(): void {
    this.displayCtx.restore();
  }

  /** Clears pattern reference cleanly on match exit. */
  dispose(): void {
    this.floorPattern = null;
    this.cachedThemeId = null;
  }
}

export interface AnimationLoopOptions {
  /** Optional input sampling hook executed at full display refresh rate even on skipped frames. */
  onInputSample?: () => void;
  /** Called each active (non-skipped) frame with clamped delta-time in seconds. Return false if paused/idle. */
  onTick: (dt: number) => boolean;
  /** Called when a frame needs to be rendered. */
  onRender: () => void;
  /** Optional 0.5s windowed FPS callback for HUD monitor & adaptive resolution scaling. */
  onFpsWindow?: (windowFps: number, smoothedFps: number) => void;
  /** Optional ~6 Hz real-time telemetry sample (frametime in ms, main-thread CPU busy %, smoothed FPS). */
  onPerfSample?: (frameTimeMs: number, cpuPct: number, smoothedFps: number) => void;
  /** Optional FPS cap (e.g. 30 for low-end frame-skip strategy; 0 or undefined = native refresh). */
  targetFps?: number;
}

/**
 * Lightweight requestAnimationFrame loop controller that:
 * - Suspends when tab is hidden
 * - Samples input at full display refresh rate (60/90/120Hz) even when frame-skipping
 * - Supports a 30FPS frame-skip cap for entry-level Android CPUs
 * - Measures real frametime (ms) and JS work CPU load (%) for the optional HUD graph
 * - Skips redundant renders while paused (unless marked dirty)
 * - Shields the loop against transient mobile browser exceptions
 */
export class AnimationFrameLoop {
  private rafId: number | null = null;
  private running = false;
  private lastTs = 0;
  private lastRenderTs = 0;
  private fpsWindowStartTs = 0;
  private stepAccum = 0;
  private dirty = true;
  private targetFps = 0;

  private fpsFrames = 0;
  private smoothedFps = 60;
  private sampleStartTs = 0;
  private sampleWorkMs = 0;
  private sampleFrameMs = 0;
  private sampleCount = 0;

  private opts: AnimationLoopOptions;

  constructor(opts: AnimationLoopOptions) {
    this.opts = opts;
    this.targetFps = opts.targetFps ?? 0;
  }

  get isRunning(): boolean {
    return this.running;
  }

  setTargetFps(fps: number): void {
    this.targetFps = fps > 0 ? fps : 0;
    this.stepAccum = 0;
    this.fpsFrames = 0;
    this.fpsWindowStartTs = 0;
  }

  markDirty(): void {
    this.dirty = true;
  }

  resetClock(): void {
    this.lastTs = 0;
    this.lastRenderTs = 0;
    this.fpsWindowStartTs = 0;
    this.sampleStartTs = 0;
    this.stepAccum = 0;
    this.fpsFrames = 0;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.dirty = true;
    this.lastTs = 0;
    this.lastRenderTs = 0;
    this.fpsWindowStartTs = 0;
    this.sampleStartTs = 0;
    this.stepAccum = 0;
    this.fpsFrames = 0;
    this.sampleWorkMs = 0;
    this.sampleFrameMs = 0;
    this.sampleCount = 0;

    const frame = (ts: number) => {
      if (!this.running) return;

      if (typeof document !== 'undefined' && document.hidden) {
        this.resetClock();
        this.rafId = requestAnimationFrame(frame);
        return;
      }

      // Anchor clocks on the very first rAF tick so performance.now() vs rAF clock drift never skews FPS
      if (this.lastTs === 0) {
        this.lastTs = ts;
        this.lastRenderTs = ts;
        this.fpsWindowStartTs = ts;
        this.sampleStartTs = ts;
        this.rafId = requestAnimationFrame(frame);
        return;
      }

      const rawWallDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;

      // Discard huge tab-switch / OS sleep pauses (> 1.5s) cleanly
      if (rawWallDt <= 0 || rawWallDt > 1.5) {
        this.lastRenderTs = ts;
        this.fpsWindowStartTs = ts;
        this.sampleStartTs = ts;
        this.stepAccum = 0;
        this.fpsFrames = 0;
        this.sampleWorkMs = 0;
        this.sampleFrameMs = 0;
        this.sampleCount = 0;
        this.rafId = requestAnimationFrame(frame);
        return;
      }

      const clampedSimRaw = Math.min(rawWallDt, 0.1);

      const inputStart = this.opts.onPerfSample ? performance.now() : 0;
      // Always sample player input at full native refresh rate for minimal touch latency
      try {
        this.opts.onInputSample?.();
      } catch {
        // Ignore transient input hook errors
      }
      const inputWorkMs = inputStart > 0 ? performance.now() - inputStart : 0;

      // Frame-skip check when capped (e.g. 30 FPS uses ~0.93 interval so 60Hz VSync cleanly halves to 30)
      if (this.targetFps > 0 && !this.dirty) {
        const minInterval = (1 / this.targetFps) * 0.93;
        this.stepAccum += rawWallDt;
        if (this.stepAccum < minInterval) {
          this.sampleWorkMs += inputWorkMs;
          const winElapsed = (ts - this.fpsWindowStartTs) / 1000;
          if (winElapsed >= 0.5 && this.fpsFrames > 0) {
            const windowFps = Math.max(1, Math.min(240, Math.round(this.fpsFrames / winElapsed)));
            this.fpsFrames = 0;
            this.fpsWindowStartTs = ts;
            this.opts.onFpsWindow?.(windowFps, Math.max(1, Math.min(240, Math.round(this.smoothedFps))));
          }
          if (this.running) {
            this.rafId = requestAnimationFrame(frame);
          }
          return;
        }
      } else {
        this.stepAccum += clampedSimRaw;
      }

      // True wall-clock frametime between rendered frames (no artificial 100ms clamp hiding lag)
      const trueFrameMs = Math.max(1, Math.min(1000, ts - this.lastRenderTs));
      this.lastRenderTs = ts;

      const simDt = Math.min(Math.max(this.stepAccum, 0.001), 0.065);
      this.stepAccum = 0;

      const workStart = this.opts.onPerfSample ? performance.now() : 0;
      let rendered = false;
      try {
        const active = this.opts.onTick(simDt);
        if (active || this.dirty) {
          this.dirty = false;
          this.opts.onRender();
          rendered = true;
        }
      } catch (err) {
        // Prevent a single bad frame from killing the whole app on low-end WebViews
        console.warn('[RenderLoop] skipped error frame:', err);
      }

      if (rendered) {
        const instFps = Math.min(240, 1000 / trueFrameMs);
        this.smoothedFps = this.smoothedFps * 0.78 + instFps * 0.22;
        this.fpsFrames++;
      }

      if (this.fpsWindowStartTs === 0) this.fpsWindowStartTs = ts;
      const winElapsed = (ts - this.fpsWindowStartTs) / 1000;
      if (winElapsed >= 0.5) {
        if (this.fpsFrames > 0) {
          const windowFps = Math.max(1, Math.min(240, Math.round(this.fpsFrames / winElapsed)));
          this.opts.onFpsWindow?.(windowFps, Math.max(1, Math.min(240, Math.round(this.smoothedFps))));
        }
        this.fpsFrames = 0;
        this.fpsWindowStartTs = ts;
      }

      if (this.opts.onPerfSample && rendered) {
        const frameWorkMs = inputWorkMs + (performance.now() - workStart);
        this.sampleWorkMs += frameWorkMs;
        this.sampleFrameMs += trueFrameMs;
        this.sampleCount++;
        const sampleElapsedMs = ts - this.sampleStartTs;
        if (sampleElapsedMs >= 180 && this.sampleCount > 0) {
          const avgFrameMs = Math.round((this.sampleFrameMs / this.sampleCount) * 10) / 10;
          const cpuPct = Math.min(
            100,
            Math.max(1, Math.round((this.sampleWorkMs / Math.max(16, sampleElapsedMs)) * 100))
          );
          this.sampleStartTs = ts;
          this.sampleWorkMs = 0;
          this.sampleFrameMs = 0;
          this.sampleCount = 0;
          this.opts.onPerfSample(avgFrameMs, cpuPct, Math.max(1, Math.min(240, Math.round(this.smoothedFps))));
        }
      }

      if (this.running) {
        this.rafId = requestAnimationFrame(frame);
      }
    };

    this.rafId = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
