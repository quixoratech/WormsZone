import { EMOTES, TRAIL_STYLES } from './data';
import { haptics } from './haptics';
import { AnimationFrameLoop, OffscreenRenderBuffer } from './offscreenBuffer';
import {
  ReplayBuffer,
  type ReplayFoodFrame,
  type ReplayRecording,
  type ReplayWormFrame,
} from './replayBuffer';
import {
  drawWormFace,
  getSprites,
  getWormSegmentStamps,
} from './sprites';
import { TrailParticlePool } from './trailParticles';
import type {
  HudSnapshot,
  LeaderboardEntry,
  OnlineSnapshotPayload,
  OnlineWormState,
  PlayerSave,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

interface SmoothWorm {
  state: OnlineWormState;
  pts: number[];
  angle: number;
  trailAccum: number;
}

export class OnlineArenaRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;

  private save: PlayerSave;
  private selfId: string;
  private isRotated: boolean;
  private onSendInput: (angle: number, boosting: boolean) => void;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private renderBuffer: OffscreenRenderBuffer;
  private renderLoop: AnimationFrameLoop;
  private lowPerfMode = false;
  private worldTime = 0;
  private worldSize = 3000;
  private timeLeft = 240;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  private camX = 0;
  private camY = 0;
  private camZoom = 0.92;

  private latestSnapshot: OnlineSnapshotPayload | null = null;
  private smoothWorms = new Map<string, SmoothWorm>();
  private trailPool = new TrailParticlePool(140);
  private runStartMs = Date.now();

  // Input state
  private targetAngle = 0;
  private joystickActive = false;
  private touchBoost = false;
  private keyBoost = false;
  private pointerBoost = false;
  private lastTouchMs = 0;
  private keysHeld = new Set<string>();
  private inputSendAccum = 0;
  private hudAccum = 0;
  private minimapAccum = 0;
  private replayBuffer: ReplayBuffer;
  private wasBoosting = false;
  private lastKnownKills = 0;
  private smoothedFps = 60;
  private currentFrameTimeMs = 16.7;
  private currentCpuPct = 18;
  private pingMs: number | null = null;
  private perfListeners = new Set<
    (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void
  >();

  constructor(
    canvas: HTMLCanvasElement,
    save: PlayerSave,
    selfId: string,
    isRotated: boolean,
    onSendInput: (angle: number, boosting: boolean) => void,
    onHudUpdate: (hud: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const ctx =
      canvas.getContext('2d', { alpha: false }) ||
      canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;

    this.save = save;
    this.selfId = selfId;
    this.isRotated = isRotated;
    this.onSendInput = onSendInput;
    this.onHudUpdate = onHudUpdate;

    const gs = save.settings;
    const q = gs.quality;
    const rawDpr = window.devicePixelRatio || 1;
    const resScale = Math.max(0.75, Math.min(2.0, gs.resolutionScale ?? 1));
    const densityMult =
      gs.particleDensity === 'ultra'
        ? 2.1
        : gs.particleDensity === 'high'
          ? 1.5
          : gs.particleDensity === 'low'
            ? 0.55
            : 1;
    const isTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
    this.lowPerfMode = q === 'low';
    const baseDpr = this.lowPerfMode
      ? 1
      : q === 'ultra'
        ? Math.min(rawDpr, 2.25)
        : q === 'high'
          ? Math.min(rawDpr, isTouch ? 1.25 : 1.5)
          : isTouch
            ? 1
            : Math.min(rawDpr, 1.25);
    this.dpr = Math.max(0.75, Math.min(2.5, baseDpr * resScale));
    const baseTrail = this.lowPerfMode ? 36 : q === 'ultra' ? 220 : q === 'high' ? 150 : 84;
    this.trailPool.setBudget(Math.max(20, Math.round(baseTrail * densityMult)));

    this.renderBuffer = new OffscreenRenderBuffer(canvas, ctx);
    this.renderBuffer.prepareFloorTheme(save.arenaTheme);
    this.renderLoop = new AnimationFrameLoop({
      onTick: (dt) => {
        this.step(dt);
        return true;
      },
      onRender: () => {
        this.render();
      },
      onPerfSample: (frameTimeMs, cpuPct) => {
        this.currentFrameTimeMs = frameTimeMs;
        this.currentCpuPct = cpuPct;
        if (this.perfListeners.size > 0) {
          this.emitPerfTick();
        }
      },
      onFpsWindow: (windowFps) => {
        this.smoothedFps = windowFps;
        this.emitPerfTick();
        const curQ = this.save.settings.quality;
        if (curQ === 'low') {
          this.renderBuffer.reportWindowFps(windowFps);
        }
      },
    });

    this.replayBuffer = new ReplayBuffer(this.worldSize, save.arenaTheme, save.foodTheme);

    this.handleResize();
    this.bindEvents();
  }

  exportReplay(): ReplayRecording | null {
    return this.replayBuffer.exportRecording();
  }

  setPingMs(ms: number | null): void {
    this.pingMs = ms;
    this.emitPerfTick();
  }

  /** Subscribes the HUD overlay directly to online renderer FPS, ping, frametime & CPU ticks. */
  subscribePerf(
    listener: (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void
  ): () => void {
    this.perfListeners.add(listener);
    listener(
      Math.max(1, Math.round(this.smoothedFps)),
      this.pingMs,
      this.currentFrameTimeMs,
      this.currentCpuPct
    );
    return () => {
      this.perfListeners.delete(listener);
    };
  }

  private emitPerfTick(): void {
    const fps = Math.max(1, Math.round(this.smoothedFps));
    for (const listener of this.perfListeners) {
      listener(fps, this.pingMs, this.currentFrameTimeMs, this.currentCpuPct);
    }
  }

  setMinimapCanvas(el: HTMLCanvasElement | null): void {
    this.minimapCanvas = el;
    this.minimapCtx = el ? el.getContext('2d') : null;
  }

  setRotated(rotated: boolean): void {
    if (this.isRotated === rotated) return;
    this.isRotated = rotated;
    this.handleResize();
  }

  setJoystickVector(nx: number, ny: number, active: boolean): void {
    this.joystickActive = active;
    this.lastTouchMs = performance.now();
    if (!active) return;
    if (nx * nx + ny * ny > 0.0004) {
      this.targetAngle = Math.atan2(ny, nx);
    }
  }

  setTouchBoost(active: boolean): void {
    this.touchBoost = active;
    this.lastTouchMs = performance.now();
  }

  pushSnapshot(snap: OnlineSnapshotPayload): void {
    this.latestSnapshot = snap;
    this.worldSize = snap.worldSize || 3000;
    this.timeLeft = snap.timeLeft ?? this.timeLeft;

    const seen = new Set<string>();
    for (let i = 0; i < snap.worms.length; i++) {
      const w = snap.worms[i];
      seen.add(w.id);
      const prev = this.smoothWorms.get(w.id);
      if (!prev) {
        this.smoothWorms.set(w.id, {
          state: w,
          pts: w.pts.slice(),
          angle: w.angle,
          trailAccum: 0,
        });
        if (w.id === this.selfId && w.pts.length >= 2) {
          this.camX = w.pts[0];
          this.camY = w.pts[1];
          this.targetAngle = w.angle;
        }
      } else {
        prev.state = w;
        if (prev.pts.length !== w.pts.length) {
          prev.pts = w.pts.slice();
        }
      }
    }
    for (const id of Array.from(this.smoothWorms.keys())) {
      if (!seen.has(id)) this.smoothWorms.delete(id);
    }
  }

  start(): void {
    this.runStartMs = Date.now();
    this.renderLoop.start();
  }

  destroy(): void {
    this.renderLoop.stop();
    this.renderBuffer.dispose();
    this.trailPool.clear();
    this.replayBuffer.clear();
    this.perfListeners.clear();
    haptics.cancel();
    this.unbindEvents();
  }

  private mapClientToStage(clientX: number, clientY: number) {
    if (this.isRotated) {
      return { x: clientY, y: window.innerWidth - clientX };
    }
    return { x: clientX, y: clientY };
  }

  private step(dt: number): void {
    this.worldTime += dt;

    // Keyboard steering override
    let kx = 0;
    let ky = 0;
    if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) ky -= 1;
    if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) ky += 1;
    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) kx -= 1;
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) kx += 1;
    if (kx !== 0 || ky !== 0) {
      this.targetAngle = Math.atan2(ky, kx);
    }

    // Send throttled player input (~22Hz) & trigger haptic on boost engage
    const boostingNow = this.touchBoost || this.keyBoost || this.pointerBoost;
    if (boostingNow && !this.wasBoosting) {
      haptics.boostStart();
    }
    this.wasBoosting = boostingNow;

    this.inputSendAccum += dt;
    if (this.inputSendAccum >= 0.045) {
      this.inputSendAccum = 0;
      this.onSendInput(this.targetAngle, boostingNow);
    }

    // Smoothly interpolate all network worms at 60fps
    const lerpAlpha = 1 - Math.exp(-16 * dt);
    const halfW = this.viewW / (2 * this.camZoom) + 120;
    const halfH = this.viewH / (2 * this.camZoom) + 120;

    for (const sw of this.smoothWorms.values()) {
      const targetPts = sw.state.pts;
      const pts = sw.pts;
      for (let i = 0; i < pts.length && i < targetPts.length; i++) {
        pts[i] += (targetPts[i] - pts[i]) * lerpAlpha;
      }
      const dAng = normalizeAngle(sw.state.angle - sw.angle);
      sw.angle = normalizeAngle(sw.angle + dAng * lerpAlpha);

      // Emit pooled movement trail motes for visible worms
      if (pts.length >= 4) {
        const tx = pts[pts.length - 2];
        const ty = pts[pts.length - 1];
        if (Math.abs(tx - this.camX) < halfW && Math.abs(ty - this.camY) < halfH) {
          const interval = sw.state.boosting ? 0.045 : 0.12;
          sw.trailAccum += dt;
          if (sw.trailAccum >= interval) {
            sw.trailAccum = 0;
            const style = TRAIL_STYLES.find((s) => s.id === sw.state.trailStyle);
            const primaryHex =
              style && style.id !== 'default' ? style.primary : sw.state.primary;
            const boostHex =
              style && style.id !== 'default' ? style.boost : sw.state.accent || '#ffe838';
            const cIdx = this.trailPool.registerColor(
              sw.state.boosting ? boostHex : primaryHex
            );
            this.trailPool.spawn(
              tx + (Math.random() - 0.5) * sw.state.radius * 0.4,
              ty + (Math.random() - 0.5) * sw.state.radius * 0.4,
              (Math.random() - 0.5) * 18,
              (Math.random() - 0.5) * 18,
              clamp(sw.state.radius * (sw.state.boosting ? 0.34 : 0.24), 3, 10),
              sw.state.boosting ? 0.35 : 0.42,
              sw.state.boosting ? 0.62 : 0.3,
              cIdx,
              sw.state.boosting
            );
          }
        }
      }
    }

    this.trailPool.update(dt);

    // Camera smoothly tracks self worm (or leader if eliminated)
    const self = this.smoothWorms.get(this.selfId);
    if (self && self.pts.length >= 2) {
      const follow = 1 - Math.exp(-10 * dt);
      this.camX += (self.pts[0] - this.camX) * follow;
      this.camY += (self.pts[1] - this.camY) * follow;
      const baseZoom = clamp(1.04 - (self.state.radius - 11.5) * 0.015, 0.56, 1.04);
      const mobileScale = Math.min(this.viewW, this.viewH) < 520 ? 0.84 : 1;
      this.camZoom += (baseZoom * mobileScale - this.camZoom) * (1 - Math.exp(-4.5 * dt));
    }

    this.hudAccum += dt;
    if (this.hudAccum >= 0.16 && this.latestSnapshot) {
      this.hudAccum = 0;
      this.pushHud();
    }

    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.1 && this.latestSnapshot) {
      this.minimapAccum = 0;
      this.renderMinimap();
    }

    // Track online kills for crisp haptic feedback
    if (self && self.state.kills > this.lastKnownKills) {
      this.lastKnownKills = self.state.kills;
      haptics.kill();
    }

    // Sample 10Hz frame into 30-second replay buffer
    if (this.latestSnapshot && this.replayBuffer.shouldSample(dt)) {
      this.captureReplayFrame();
    }
  }

  private captureReplayFrame(): void {
    const snap = this.latestSnapshot;
    if (!snap) return;
    this.replayBuffer.setMeta(this.worldSize, this.save.arenaTheme, this.save.foodTheme);

    const halfW = this.viewW / (2 * this.camZoom) + 180;
    const halfH = this.viewH / (2 * this.camZoom) + 180;
    const minX = this.camX - halfW;
    const maxX = this.camX + halfW;
    const minY = this.camY - halfH;
    const maxY = this.camY + halfH;

    const worms: ReplayWormFrame[] = [];
    for (const sw of this.smoothWorms.values()) {
      const s = sw.state;
      const pts = sw.pts;
      if (pts.length < 2) continue;
      this.replayBuffer.registerStyle({
        id: s.id,
        name: s.name,
        skinId: s.skinId,
        primary: s.primary,
        secondary: s.secondary,
        accent: s.accent,
        pattern: s.pattern,
        eyeStyle: s.eyeStyle,
        mouthStyle: s.mouthStyle,
        accessory: s.accessory,
        isPlayer: s.id === this.selfId,
        hasAura: s.skinLevel >= 3,
      });
      const rounded: number[] = new Array(pts.length);
      for (let i = 0; i < pts.length; i++) rounded[i] = Math.round(pts[i]);
      worms.push({
        id: s.id,
        r: Math.round(s.radius * 10) / 10,
        a: Math.round(sw.angle * 100) / 100,
        b: s.boosting ? 1 : 0,
        sh: s.shield > 0 ? 1 : 0,
        pts: rounded,
      });
    }

    const foods: ReplayFoodFrame[] = [];
    for (let i = 0; i < snap.foods.length && foods.length < 95; i++) {
      const f = snap.foods[i];
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
      foods.push({
        x: Math.round(f.x),
        y: Math.round(f.y),
        si: f.si,
        c: f.c,
        s: f.c ? (f.v > 1 ? 36 : 26) : f.cp ? 28 : 24,
      });
    }

    const self = this.smoothWorms.get(this.selfId);
    this.replayBuffer.pushFrame({
      t: (Date.now() - this.runStartMs) / 1000,
      camX: Math.round(this.camX),
      camY: Math.round(this.camY),
      camZoom: Math.round(this.camZoom * 1000) / 1000,
      score: self ? self.state.mass : 0,
      kills: self ? self.state.kills : this.lastKnownKills,
      worms,
      foods,
    });
  }

  private pushHud(): void {
    const snap = this.latestSnapshot;
    if (!snap) return;
    const sorted = [...snap.worms].sort((a, b) => b.mass - a.mass);
    const leaderboard: LeaderboardEntry[] = sorted.slice(0, 9).map((w, idx) => ({
      rank: idx + 1,
      name: w.name,
      score: w.mass,
      isPlayer: w.id === this.selfId,
    }));
    const selfIdx = sorted.findIndex((w) => w.id === this.selfId);
    const self = selfIdx >= 0 ? sorted[selfIdx] : null;

    this.onHudUpdate({
      score: self?.mass ?? 0,
      rank: selfIdx >= 0 ? selfIdx + 1 : sorted.length + 1,
      totalInArena: sorted.length,
      coins: self?.coins ?? 0,
      defeated: self?.kills ?? 0,
      lifetimeSec: Math.floor((Date.now() - this.runStartMs) / 1000),
      timeRemainingSec: snap.timeLeft,
      leaderboard,
      buffs: [],
      mission: null,
      boosting: Boolean(self?.boosting),
      fps: Math.max(1, Math.round(this.smoothedFps)),
      pingMs: this.pingMs,
      killToast: snap.killFeed || null,
      missionToast: null,
      emoteActive: self?.emote ?? 'none',
    });
  }

  private render(): void {
    const w = this.viewW;
    const h = this.viewH;
    const sprites = getSprites();
    const halfWorld = this.worldSize / 2;

    const ctx = this.renderBuffer.beginFrame('#09162e');

    ctx.translate(w / 2, h / 2);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    const minX = this.camX - w / (2 * this.camZoom) - 100;
    const maxX = this.camX + w / (2 * this.camZoom) + 100;
    const minY = this.camY - h / (2 * this.camZoom) - 100;
    const maxY = this.camY + h / (2 * this.camZoom) + 100;

    // Pre-baked offscreen floor tile blit (strictly clipped to visible world bounds)
    const fx0 = Math.max(-halfWorld, minX);
    const fy0 = Math.max(-halfWorld, minY);
    const fx1 = Math.min(halfWorld, maxX);
    const fy1 = Math.min(halfWorld, maxY);
    this.renderBuffer.blitFloor(ctx, fx0, fy0, fx1, fy1, '#134c88');

    // Glowing arena boundary
    ctx.strokeStyle = '#ff3864';
    ctx.lineWidth = 10;
    ctx.strokeRect(-halfWorld, -halfWorld, this.worldSize, this.worldSize);

    // Foods & coins
    const snap = this.latestSnapshot;
    if (snap) {
      const foodSprites = sprites.foods[this.save.foodTheme] || sprites.foods.classic;
      for (let i = 0; i < snap.foods.length; i++) {
        const f = snap.foods[i];
        if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
        const bob = Math.sin(this.worldTime * 3.4 + f.id) * 1.8;
        if (f.c) {
          const s = f.v > 1 ? 36 : 26;
          ctx.drawImage(sprites.coin, f.x - s / 2, f.y - s / 2 + bob, s, s);
        } else {
          const img = foodSprites[f.si % foodSprites.length];
          const s = f.cp ? 28 : 24;
          ctx.drawImage(img, f.x - s / 2, f.y - s / 2 + bob, s, s);
        }
      }
    }

    // Pooled trails underneath worms
    this.trailPool.render(ctx, minX, maxX, minY, maxY);

    // Draw other worms first, self on top
    let selfSmooth: SmoothWorm | null = null;
    for (const sw of this.smoothWorms.values()) {
      if (sw.state.id === this.selfId) {
        selfSmooth = sw;
        continue;
      }
      this.drawSmoothWorm(ctx, sw, false, minX, maxX, minY, maxY);
    }
    if (selfSmooth) {
      this.drawSmoothWorm(ctx, selfSmooth, true, minX, maxX, minY, maxY);
      // Orange direction arrow
      if (selfSmooth.pts.length >= 2) {
        const hx = selfSmooth.pts[0];
        const hy = selfSmooth.pts[1];
        const dist = selfSmooth.state.radius + 32;
        ctx.save();
        ctx.translate(
          hx + Math.cos(this.targetAngle) * dist,
          hy + Math.sin(this.targetAngle) * dist
        );
        ctx.rotate(this.targetAngle);
        ctx.fillStyle = selfSmooth.state.boosting ? '#ffe135' : '#f5921d';
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(-9, -10);
        ctx.lineTo(-4, 0);
        ctx.lineTo(-9, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Optional Ambient Lighting & Vignette for higher-end devices
    if (this.save.settings.ambientLighting && !this.save.settings.highPerformanceMode) {
      ctx.save();
      const effScale = this.renderBuffer.effectiveScale;
      ctx.setTransform(effScale, 0, 0, effScale, 0, 0);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const outerR = Math.hypot(cx, cy) * 1.05;
      const vig = ctx.createRadialGradient(cx, cy, outerR * 0.36, cx, cy, outerR);
      vig.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
      vig.addColorStop(0.62, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(2, 8, 28, 0.44)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    this.renderBuffer.present();
  }

  private drawSmoothWorm(
    ctx: CanvasRenderingContext2D,
    sw: SmoothWorm,
    isSelf: boolean,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    const s = sw.state;
    const pts = sw.pts;
    const segCount = Math.floor(pts.length / 2);
    if (segCount === 0) return;

    const r = s.radius;
    const d = r * 2.46;
    const stamps = getWormSegmentStamps(
      `${s.skinId}_${s.primary}_${s.secondary}_${s.pattern}`,
      s.primary,
      s.secondary,
      s.accent,
      s.pattern
    );

    const prevAlpha = ctx.globalAlpha;
    const hp = Boolean(this.save.settings.highPerformanceMode);
    if (this.save.settings.dynamicShadows && !hp) {
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#030814';
      const offX = Math.max(4, r * 0.28);
      const offY = Math.max(6, r * 0.42);
      const shStep = segCount > 36 ? 2 : 1;
      for (let i = segCount - 1; i >= 0; i -= shStep) {
        const px = pts[i * 2];
        const py = pts[i * 2 + 1];
        if (px + r < minX || px - r > maxX || py + r < minY || py - r > maxY) continue;
        ctx.beginPath();
        ctx.arc(px + offX, py + offY, r * 0.96, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = prevAlpha;
    }
    if (this.save.settings.bloomGlow && !hp && (s.boosting || isSelf)) {
      ctx.globalAlpha = s.boosting ? 0.28 : 0.16;
      ctx.fillStyle = s.accent || s.primary || '#ffe838';
      const glowR = r * (s.boosting ? 1.65 : 1.4);
      for (let i = segCount - 1; i >= 0; i -= 2) {
        const px = pts[i * 2];
        const py = pts[i * 2 + 1];
        if (px + glowR < minX || px - glowR > maxX || py + glowR < minY || py - glowR > maxY) continue;
        ctx.beginPath();
        ctx.arc(px, py, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = prevAlpha;
    }
    if (s.shield > 0) {
      ctx.globalAlpha = 0.65 + Math.sin(this.worldTime * 18) * 0.2;
    }

    // Subtle luminous aura for upgraded Lv.3+ skins
    if (s.skinLevel >= 3) {
      const auraR = r * (1.42 + Math.sin(this.worldTime * 5) * 0.08);
      ctx.save();
      ctx.globalAlpha = s.shield > 0 ? 0.14 : 0.22;
      ctx.fillStyle = s.accent || '#ffe838';
      for (let i = segCount - 1; i >= 0; i -= 3) {
        const px = pts[i * 2];
        const py = pts[i * 2 + 1];
        if (px < minX || px > maxX || py < minY || py > maxY) continue;
        ctx.beginPath();
        ctx.arc(px, py, auraR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Body tail -> head
    for (let i = segCount - 1; i >= 0; i--) {
      const px = pts[i * 2];
      const py = pts[i * 2 + 1];
      if (px + r < minX || px - r > maxX || py + r < minY || py - r > maxY) continue;
      const scale = i > segCount - 5 ? 0.68 + ((segCount - 1 - i) / 4) * 0.32 : 1;
      const sd = d * scale;
      ctx.drawImage(stamps[i & 3], px - sd / 2, py - sd / 2, sd, sd);
    }

    // Head face & accessory
    const hx = pts[0];
    const hy = pts[1];
    if (hx + r * 2 >= minX && hx - r * 2 <= maxX && hy + r * 2 >= minY && hy - r * 2 <= maxY) {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(sw.angle);
      drawWormFace(ctx, r, s.eyeStyle, s.mouthStyle, s.accent, s.accessory, 0, 0);
      ctx.restore();

      // Emote bubble
      if (s.emote && s.emote !== 'none') {
        const em = EMOTES.find((e) => e.id === s.emote);
        if (em) {
          ctx.save();
          ctx.translate(hx, hy - r - 30);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(-20, -18, 40, 32, 10);
          ctx.fill();
          ctx.font = '19px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(em.emoji, 0, -2);
          ctx.restore();
        }
      }

      // Name tag (with gold level star for upgraded skins)
      if (!isSelf && this.save.settings.showOverlay) {
        const label = s.skinLevel > 1 ? `★${s.skinLevel} ${s.name}` : s.name;
        ctx.font = '800 12px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillText(label, hx + 1, hy - r - 11);
        ctx.fillStyle = s.isBot ? 'rgba(255,255,255,0.85)' : '#7cf3ff';
        ctx.fillText(label, hx, hy - r - 12);
      }
    }

    ctx.globalAlpha = prevAlpha;
  }

  private renderMinimap(): void {
    const mctx = this.minimapCtx;
    const mc = this.minimapCanvas;
    const snap = this.latestSnapshot;
    if (!mctx || !mc || !snap) return;

    const size = mc.width;
    const half = this.worldSize / 2;
    mctx.clearRect(0, 0, size, size);
    mctx.fillStyle = 'rgba(7, 14, 34, 0.78)';
    mctx.fillRect(0, 0, size, size);

    for (let i = 0; i < snap.worms.length; i++) {
      const w = snap.worms[i];
      if (w.pts.length < 2) continue;
      const mx = ((w.pts[0] + half) / this.worldSize) * size;
      const my = ((w.pts[1] + half) / this.worldSize) * size;
      const isSelf = w.id === this.selfId;
      mctx.fillStyle = isSelf ? '#4dff52' : w.isBot ? 'rgba(255,255,255,0.65)' : '#52d6ff';
      mctx.beginPath();
      mctx.arc(mx, my, isSelf ? 3.5 : 2.2, 0, Math.PI * 2);
      mctx.fill();
    }
  }

  private handleResize = (): void => {
    if (this.isRotated) {
      this.viewW = Math.max(320, Math.floor(window.innerHeight));
      this.viewH = Math.max(240, Math.floor(window.innerWidth));
    } else {
      const rect = this.canvas.parentElement?.getBoundingClientRect();
      this.viewW = Math.max(320, Math.floor(rect?.width || window.innerWidth));
      this.viewH = Math.max(240, Math.floor(rect?.height || window.innerHeight));
    }
    this.renderBuffer.configure(
      this.viewW,
      this.viewH,
      this.dpr,
      this.lowPerfMode,
      this.save.settings.antiAliasing !== false
    );
    this.renderLoop.markDirty();
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.joystickActive || performance.now() - this.lastTouchMs < 700) return;
    const pt = this.mapClientToStage(e.clientX, e.clientY);
    const dx = pt.x - this.viewW / 2;
    const dy = pt.y - this.viewH / 2;
    if (dx * dx + dy * dy > 16) {
      this.targetAngle = Math.atan2(dy, dx);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.joystickActive || performance.now() - this.lastTouchMs < 700) return;
    if (e.button === 0) this.pointerBoost = true;
  };

  private handleMouseUp = (): void => {
    this.pointerBoost = false;
  };

  private handleCanvasTouch = (e: TouchEvent): void => {
    const preset = this.save.settings.controlPreset;
    if (preset === 'joystick' || preset === 'floating' || preset === 'tap') return;
    if (e.cancelable) e.preventDefault();
    this.lastTouchMs = performance.now();
    const t = e.touches[0];
    if (t) {
      const pt = this.mapClientToStage(t.clientX, t.clientY);
      const dx = pt.x - this.viewW / 2;
      const dy = pt.y - this.viewH / 2;
      if (dx * dx + dy * dy > 16) {
        this.targetAngle = Math.atan2(dy, dx);
      }
    }
    this.touchBoost = e.touches.length >= 2;
  };

  private handleCanvasTouchEnd = (e: TouchEvent): void => {
    const preset = this.save.settings.controlPreset;
    if (preset === 'joystick' || preset === 'floating' || preset === 'tap') return;
    if (e.touches.length < 2) this.touchBoost = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keysHeld.add(e.code);
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyBoost = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyBoost = false;
    }
  };

  private handleBlur = (): void => {
    this.keysHeld.clear();
    this.keyBoost = false;
    this.pointerBoost = false;
    this.touchBoost = false;
    this.joystickActive = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('touchstart', this.handleCanvasTouch, { passive: false });
    this.canvas.addEventListener('touchmove', this.handleCanvasTouch, { passive: false });
    this.canvas.addEventListener('touchend', this.handleCanvasTouchEnd, { passive: true });
    this.canvas.addEventListener('touchcancel', this.handleCanvasTouchEnd, { passive: true });
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('touchstart', this.handleCanvasTouch);
    this.canvas.removeEventListener('touchmove', this.handleCanvasTouch);
    this.canvas.removeEventListener('touchend', this.handleCanvasTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.handleCanvasTouchEnd);
  }
}
