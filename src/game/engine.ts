import { soundEngine } from './audio';
import {
  ARENA_THEMES,
  BOT_NAMES,
  EMOTES,
  GAME_MODES,
  getSkinById,
  POTION_INFO,
  POTION_LIST,
  TRAIL_STYLES,
  WORM_SKINS,
} from './data';
import { haptics } from './haptics';
import { AnimationFrameLoop, OffscreenRenderBuffer } from './offscreenBuffer';
import type {
  WorkerFramePayload,
  WorkerInMessage,
  WorkerObstacleDraw,
  WorkerOutMessage,
  WorkerPopupDraw,
  WorkerPotionDraw,
  WorkerRadarDraw,
  WorkerWormDraw,
} from './renderWorker';
import {
  ReplayBuffer,
  type ReplayFoodFrame,
  type ReplayRecording,
  type ReplayWormFrame,
} from './replayBuffer';
import { SpatialGrid } from './spatialGrid';
import {
  drawWormFace,
  getSprites,
  getWormSegmentStamps,
} from './sprites';
import { getSkinBonuses } from './storage';
import { TrailParticlePool } from './trailParticles';
import type {
  ActiveBuffHUD,
  ArenaThemeId,
  EmoteId,
  FoodThemeId,
  GameModeId,
  HudSnapshot,
  LeaderboardEntry,
  MissionHUD,
  PlayerSave,
  PotionType,
  RunSummary,
  WormSkin,
} from './types';

interface Vec2 {
  x: number;
  y: number;
}

interface FoodItem {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  spriteIdx: number;
  scale: number;
  isCoin: boolean;
  isBigCoin: boolean;
  isCorpse: boolean;
  bobPhase: number;
  age: number;
  alive: boolean;
  magnetTargetId: number;
}

interface PotionPickup {
  id: number;
  x: number;
  y: number;
  type: PotionType;
  bobPhase: number;
  alive: boolean;
}

interface ChestPickup {
  id: number;
  x: number;
  y: number;
  bobPhase: number;
  alive: boolean;
}

interface Obstacle {
  x: number;
  y: number;
  radius: number;
  kind: 'rock' | 'log';
}

type AiBehavior = 'aggressive' | 'cautious' | 'forager';

interface WormEntity {
  id: number;
  name: string;
  isPlayer: boolean;
  skin: WormSkin;
  stampKey: string;
  stamps: HTMLCanvasElement[];
  segments: Vec2[];
  angle: number;
  targetAngle: number;
  mass: number;
  coins: number;
  radius: number;
  boosting: boolean;
  boostShedAccum: number;
  alive: boolean;
  shieldTime: number;
  chomp: number;
  aiBehavior: AiBehavior;
  aiTurnTimer: number;
  aiWanderAngle: number;
  aiBoostTimer: number;
  aiPersonality: number; // 0..1 aggression intensity
  trailAccum: number;
  trailColorIdx: number;
  boostTrailColorIdx: number;
  killedById: number;
  buffs: Partial<Record<PotionType, { remaining: number; total: number }>>;
}

interface SegRef {
  wormId: number;
  x: number;
  y: number;
  r: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  isCoin: boolean;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface MissionState {
  kind: 'coins' | 'food' | 'kills' | 'potions' | 'mass';
  label: string;
  current: number;
  target: number;
  timeLeft: number;
  totalTime: number;
  rewardCoins: number;
}

interface AmbientLeader {
  name: string;
  score: number;
  growthPerSec: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnded: (summary: RunSummary) => void;
  onConsumeQuickPotion: (type: 'magnet' | 'speed' | 'zoom') => void;
  onStatIncrement: (delta: {
    food?: number;
    coins?: number;
    chests?: number;
    potions?: number;
    kills?: number;
  }) => void;
}

const WORLD_SIZE = 4400;
const HALF_WORLD = WORLD_SIZE / 2;
const BASE_SPEED = 142;
const BOOST_MULT = 1.88;
// Configurable steering feel (rad/s) — prevents instant 180-degree reversals at any FPS
const MAX_TURN_SPEED_RAD = 5.15;
const MOBILITY_TURN_SPEED_RAD = 7.6;
const ANGLE_SMOOTH_RATE = 13.5;
const JOYSTICK_DEADZONE = 0.08;

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class WormsGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private minimapCanvas: HTMLCanvasElement | null = null;
  private minimapCtx: CanvasRenderingContext2D | null = null;

  private callbacks: EngineCallbacks;
  private save: PlayerSave;
  private mode: GameModeId;
  private arenaTheme: ArenaThemeId;
  private foodTheme: FoodThemeId;
  private scoreMult: number;
  private isDungeon: boolean;
  private isCoinMode: boolean;

  private renderBuffer: OffscreenRenderBuffer | null = null;
  private renderWorker: Worker | null = null;
  private workerBusy = false;
  private workerAdaptiveScale = 1;
  private workerLowFpsStreak = 0;
  private workerHighFpsStreak = 0;
  private registeredWorkerStyles = new Set<number>();
  private highPerfMode = false;
  private renderLoop: AnimationFrameLoop;
  private paused = false;
  private awaitingRevive = false;
  private revivedAlready = false;

  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;

  private camX = 0;
  private camY = 0;
  private camZoom = 0.92;
  private shakeTime = 0;
  private shakeMag = 0;
  private hitstopTimer = 0;

  private nextId = 1;
  private worms: WormEntity[] = [];
  private player!: WormEntity;
  private foods: FoodItem[] = [];
  private potions: PotionPickup[] = [];
  private chests: ChestPickup[] = [];
  private obstacles: Obstacle[] = [];
  private ambientLeaders: AmbientLeader[] = [];
  private nameDeck: string[] = [];
  private nameDeckIdx = 0;
  private baseArenaPop = 124;

  private foodGrid = new SpatialGrid<FoodItem>(140);
  private segGrid = new SpatialGrid<SegRef>(120);
  private segRefPool: SegRef[] = [];
  private segRefCursor = 0;
  private queryFoods: FoodItem[] = [];
  private querySegs: SegRef[] = [];
  private aiEnemySegs: SegRef[] = [];
  private readonly aiRayOffsets = [
    -2.78, -2.35, -1.92, -1.5, -1.08, -0.7, -0.34, 0, 0.34, 0.7, 1.08, 1.5, 1.92, 2.35, 2.78,
  ];
  private lowPerfMode = false;

  private particles: Particle[] = [];
  private trailPool = new TrailParticlePool(170);
  private popups: FloatingPopup[] = [];

  private targetBotCount = 28;
  private targetFoodCount = 520;
  private targetCoinCount = 45;
  private targetPotionCount = 14;
  private targetChestCount = 6;
  private maxParticles = 84;

  // Run telemetry
  private lifetimeSec = 0;
  private timeRemainingSec: number | null = null;
  private coinsCollected = 0;
  private defeatedCount = 0;
  private hudTimer = 0;
  private statFlushTimer = 0;
  private minimapTimer = 0;
  private frameIndex = 0;
  private autoLowPerf = false;
  private autoLowStreak = 0;
  private themeBgColor = '#134c88';
  private currentFps = 60;
  private currentFrameTimeMs = 16.7;
  private currentCpuPct = 18;
  private perfListeners = new Set<
    (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void
  >();
  private worldTime = 0;
  private floorPattern: CanvasPattern | null = null;

  // Input state
  private isRotated = false;
  private pointerActive = false;
  private pointerScreenX = 0;
  private pointerScreenY = 0;
  private joystickAngle: number | null = null;
  private joystickX = 0;
  private joystickY = 0;
  private joystickMag = 0;
  private joystickActive = false;
  private keyBoost = false;
  private pointerBoost = false;
  private touchBoost = false;
  private canvasTouchBoost = false;
  private followTouchId: number | null = null;
  private lastTouchTapMs = 0;
  private lastTouchInputMs = 0;
  private doubleTapBoostActive = false;
  private keysHeld = new Set<string>();

  // Toasts & mission
  private toastSeq = 1;
  private killToast: { id: number; text: string; ttl: number } | null = null;
  private missionToast: { id: number; text: string; ttl: number } | null = null;
  private mission: MissionState | null = null;

  // Advanced gameplay mechanics (zero-allocation, 60fps-friendly)
  private comboCount = 0;
  private comboTimer = 0;
  private killStreak = 0;
  private killStreakTimer = 0;
  private slipstreamCharge = 0; // 0..100
  private nearMissCooldown = 0;
  private dashActiveTimer = 0;
  private dashCooldownTimer = 0;
  private readonly DASH_DURATION = 0.42;
  private readonly DASH_COOLDOWN = 6.5;
  private emoteTimer = 0;
  private activeEmote: EmoteId = 'none';

  // Stat batch accumulator
  private statDelta = { food: 0, coins: 0, chests: 0, potions: 0, kills: 0 };

  // 30-second circular replay buffer (10 Hz) & boost haptic edge tracker
  private replayBuffer: ReplayBuffer;
  private wasPlayerBoosting = false;

  constructor(
    canvas: HTMLCanvasElement,
    save: PlayerSave,
    mode: GameModeId,
    callbacks: EngineCallbacks,
    isRotated = false
  ) {
    this.canvas = canvas;
    this.save = save;
    this.mode = mode;
    this.callbacks = callbacks;
    this.isRotated = isRotated;
    this.highPerfMode = Boolean(save.settings.highPerformanceMode);

    const modeDef = GAME_MODES.find((m) => m.id === mode) ?? GAME_MODES[0];
    this.scoreMult = modeDef.scoreMult;
    this.isDungeon = Boolean(modeDef.isDungeon);
    this.isCoinMode = Boolean(modeDef.coinMode);
    this.timeRemainingSec = modeDef.durationSec;

    this.arenaTheme = this.isDungeon ? 'dungeon' : save.arenaTheme;
    this.themeBgColor = (ARENA_THEMES[this.arenaTheme] ?? ARENA_THEMES.classic_blue).bg;
    this.foodTheme = this.isDungeon ? 'mushroom' : save.foodTheme;
    this.replayBuffer = new ReplayBuffer(WORLD_SIZE, this.arenaTheme, this.foodTheme);

    // Attempt OffscreenCanvas WebWorker rendering FIRST (before calling getContext('2d')!)
    const canTryWorker =
      save.settings.workerRendering !== false &&
      canvas.dataset.wzTransferred !== '1' &&
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined' &&
      typeof canvas.transferControlToOffscreen === 'function';

    if (canTryWorker) {
      try {
        const offscreen = canvas.transferControlToOffscreen();
        canvas.dataset.wzTransferred = '1';
        const worker = new Worker(new URL('./renderWorker.ts', import.meta.url), {
          type: 'module',
        });
        worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
          if (ev.data?.type === 'frameDone' || ev.data?.type === 'ready') {
            this.workerBusy = false;
          } else if (ev.data?.type === 'error') {
            this.workerBusy = false;
          }
        };
        worker.onerror = () => {
          this.workerBusy = false;
        };
        this.renderWorker = worker;
        const initMsg: WorkerInMessage = {
          type: 'init',
          canvas: offscreen,
          viewW: this.viewW,
          viewH: this.viewH,
          scale: this.dpr,
          lowPerfMode: this.lowPerfMode || this.highPerfMode,
          arenaTheme: this.arenaTheme,
          foodTheme: this.foodTheme,
        };
        worker.postMessage(initMsg, [offscreen]);
      } catch {
        this.renderWorker = null;
      }
    }

    if (!this.renderWorker) {
      const ctx =
        canvas.getContext('2d', { alpha: false }) ||
        canvas.getContext('2d');
      if (!ctx) {
        throw new Error('2D canvas context unavailable on this device.');
      }
      this.ctx = ctx;
      this.renderBuffer = new OffscreenRenderBuffer(canvas, ctx);
    }

    this.renderLoop = new AnimationFrameLoop({
      targetFps: save.settings.fpsCap30 ? 30 : 0,
      onInputSample: () => {
        // Keep touch/joystick/pointer steering sampled at full display refresh rate
        if (!this.paused && !this.awaitingRevive && this.player?.alive) {
          this.updatePlayerInput();
        }
      },
      onTick: (dt) => {
        if (this.paused || this.awaitingRevive) return false;
        this.update(dt);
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
        this.currentFps = windowFps;
        this.emitPerfTick();
        if (!this.paused && !this.awaitingRevive) {
          this.reportAdaptiveFps(windowFps);
        }
      },
    });

    this.applyQualityPreset();
    this.initPools();
    this.handleResize();
    this.initWorld();
    this.bindEvents();
  }

  setRotated(rotated: boolean): void {
    if (this.isRotated === rotated) return;
    this.isRotated = rotated;
    this.handleResize();
  }

  /** Subscribes a HUD overlay directly to the engine's frame-tick FPS, frametime & CPU updates. */
  subscribePerf(
    listener: (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void
  ): () => void {
    this.perfListeners.add(listener);
    listener(this.currentFps, 0, this.currentFrameTimeMs, this.currentCpuPct);
    return () => {
      this.perfListeners.delete(listener);
    };
  }

  private emitPerfTick(): void {
    for (const listener of this.perfListeners) {
      listener(this.currentFps, 0, this.currentFrameTimeMs, this.currentCpuPct);
    }
  }

  private mapClientToStage(clientX: number, clientY: number): { x: number; y: number } {
    if (this.isRotated) {
      return {
        x: clientY,
        y: window.innerWidth - clientX,
      };
    }
    return { x: clientX, y: clientY };
  }

  private applyQualityPreset(): void {
    const s = this.save.settings;
    const q = s.quality;
    const rawDpr = window.devicePixelRatio || 1;
    const resScale = clamp(s.resolutionScale ?? 1, 0.75, 2.0);
    const isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);

    const densityMult =
      s.particleDensity === 'ultra'
        ? 2.1
        : s.particleDensity === 'high'
          ? 1.5
          : s.particleDensity === 'low'
            ? 0.55
            : 1;

    // Strictly honor the user's selected graphics preset — never silently downgrade to Low
    this.autoLowPerf = false;
    this.autoLowStreak = 0;

    if (q === 'low') {
      // Optimized specifically for entry-level 1-4GB RAM Android phones
      this.lowPerfMode = true;
      this.dpr = clamp(resScale, 0.75, 1.5);
      this.targetBotCount = 14;
      this.targetFoodCount = 210;
      this.targetCoinCount = this.isDungeon ? 40 : 22;
      this.targetPotionCount = this.mode === 'goldrush' ? 12 : 8;
      this.targetChestCount = this.isDungeon ? 6 : 4;
      this.maxParticles = Math.max(16, Math.round(24 * densityMult));
      this.trailPool.setBudget(Math.max(20, Math.round(36 * densityMult)));
    } else if (q === 'ultra') {
      // Flagship phones, tablets & desktops: crisp Hi-DPI, rich world density, lavish trails
      this.lowPerfMode = false;
      this.dpr = clamp(Math.min(rawDpr, 2.25) * resScale, 1, 2.5);
      this.targetBotCount = 34;
      this.targetFoodCount = 620;
      this.targetCoinCount = this.isDungeon ? 92 : 54;
      this.targetPotionCount = this.mode === 'goldrush' ? 24 : 15;
      this.targetChestCount = this.isDungeon ? 12 : 8;
      this.maxParticles = Math.round(115 * densityMult);
      this.trailPool.setBudget(Math.round(220 * densityMult));
    } else if (q === 'high') {
      this.lowPerfMode = false;
      this.dpr = clamp(Math.min(rawDpr, isTouchDevice ? 1.25 : 1.5) * resScale, 0.75, 2.5);
      this.targetBotCount = 28;
      this.targetFoodCount = 480;
      this.targetCoinCount = this.isDungeon ? 75 : 42;
      this.targetPotionCount = this.mode === 'goldrush' ? 20 : 12;
      this.targetChestCount = this.isDungeon ? 10 : 6;
      this.maxParticles = Math.round(76 * densityMult);
      this.trailPool.setBudget(Math.round(150 * densityMult));
    } else {
      this.lowPerfMode = false;
      const baseDpr = isTouchDevice ? 1 : Math.min(rawDpr, 1.25);
      this.dpr = clamp(baseDpr * resScale, 0.75, 2.25);
      this.targetBotCount = isTouchDevice ? 18 : 22;
      this.targetFoodCount = isTouchDevice ? 290 : 380;
      this.targetCoinCount = this.isDungeon ? 58 : 32;
      this.targetPotionCount = this.mode === 'goldrush' ? 16 : 10;
      this.targetChestCount = this.isDungeon ? 8 : 5;
      this.maxParticles = Math.round(48 * densityMult);
      this.trailPool.setBudget(Math.round(84 * densityMult));
    }
  }

  private initPools(): void {
    this.trailPool.clear();
    this.particles = [];
    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#fff',
        life: 0,
        maxLife: 0.5,
        isCoin: false,
      });
    }
    this.popups = [];
    for (let i = 0; i < 28; i++) {
      this.popups.push({
        active: false,
        x: 0,
        y: 0,
        vy: -40,
        text: '',
        color: '#5cff47',
        life: 0,
        maxLife: 0.75,
        scale: 1,
      });
    }
  }

  setMinimapCanvas(canvas: HTMLCanvasElement | null): void {
    this.minimapCanvas = canvas;
    this.minimapCtx = canvas ? canvas.getContext('2d') : null;
  }

  updateSaveReference(save: PlayerSave): void {
    const prevS = this.save.settings;
    const nextS = save.settings;
    const qualityChanged = nextS.quality !== prevS.quality;
    const highPerfChanged = Boolean(nextS.highPerformanceMode) !== this.highPerfMode;
    const capChanged = Boolean(nextS.fpsCap30) !== Boolean(prevS.fpsCap30);
    const gfxChanged =
      nextS.resolutionScale !== prevS.resolutionScale ||
      nextS.antiAliasing !== prevS.antiAliasing ||
      nextS.particleDensity !== prevS.particleDensity;
    this.save = save;
    this.highPerfMode = Boolean(nextS.highPerformanceMode);

    if (highPerfChanged && this.highPerfMode) {
      this.trailPool.clear();
      for (let i = 0; i < this.particles.length; i++) {
        this.particles[i].active = false;
      }
    }
    if (capChanged) {
      this.renderLoop.setTargetFps(nextS.fpsCap30 ? 30 : 0);
    }
    if (qualityChanged || highPerfChanged || gfxChanged) {
      this.autoLowPerf = false;
      this.autoLowStreak = 0;
      this.workerAdaptiveScale = 1;
      this.workerLowFpsStreak = 0;
      this.workerHighFpsStreak = 0;
      this.renderBuffer?.resetAdaptiveScale();
      this.applyQualityPreset();
      // Grow particle pool if user raised quality/density mid-match
      while (this.particles.length < this.maxParticles) {
        this.particles.push({
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          size: 4,
          color: '#fff',
          life: 0,
          maxLife: 0.5,
          isCoin: false,
        });
      }
      this.handleResize();
    }
  }

  private getResolutionFactor(): number {
    return this.renderBuffer ? this.renderBuffer.resolutionFactor : this.workerAdaptiveScale;
  }

  private syncRendererDimensions(): void {
    const low = this.lowPerfMode || this.highPerfMode;
    const aa = this.save.settings.antiAliasing !== false;
    if (this.renderBuffer) {
      this.renderBuffer.configure(this.viewW, this.viewH, this.dpr, low, aa);
    } else if (this.renderWorker) {
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;
      const msg: WorkerInMessage = {
        type: 'resize',
        viewW: this.viewW,
        viewH: this.viewH,
        scale: Math.max(0.5, this.dpr * this.workerAdaptiveScale),
        lowPerfMode: low,
        antiAliasing: aa,
      };
      this.renderWorker.postMessage(msg);
    }
  }

  private reportAdaptiveFps(fps: number): void {
    // Only allow gentle adaptive resolution scaling on Low preset so Balanced/High/Ultra stay crisp
    if (this.save.settings.quality !== 'low') {
      if (this.workerAdaptiveScale < 0.99) {
        this.workerAdaptiveScale = 1;
        this.syncRendererDimensions();
      }
      return;
    }
    if (this.renderBuffer) {
      this.renderBuffer.reportWindowFps(fps);
      return;
    }
    if (!this.renderWorker) return;
    const targetLow = this.save.settings.fpsCap30 ? 22 : 30;
    const targetHigh = this.save.settings.fpsCap30 ? 29 : 52;
    if (fps < targetLow) {
      this.workerLowFpsStreak += fps < 16 ? 2 : 1;
      this.workerHighFpsStreak = 0;
      if (this.workerLowFpsStreak >= 2) {
        this.workerLowFpsStreak = 0;
        const steps = [1, 0.85, 0.72, 0.6, 0.52];
        for (let i = 0; i < steps.length; i++) {
          if (steps[i] < this.workerAdaptiveScale - 0.01) {
            this.workerAdaptiveScale = steps[i];
            this.syncRendererDimensions();
            break;
          }
        }
      }
    } else if (fps >= targetHigh) {
      this.workerHighFpsStreak++;
      this.workerLowFpsStreak = 0;
      if (this.workerHighFpsStreak >= 6) {
        this.workerHighFpsStreak = 0;
        const steps = [0.52, 0.6, 0.72, 0.85, 1];
        for (let i = 0; i < steps.length; i++) {
          if (steps[i] > this.workerAdaptiveScale + 0.01) {
            this.workerAdaptiveScale = steps[i];
            this.syncRendererDimensions();
            break;
          }
        }
      }
    } else {
      this.workerLowFpsStreak = 0;
      this.workerHighFpsStreak = 0;
    }
  }

  setJoystickVector(nx: number, ny: number, active: boolean): void {
    this.joystickActive = active;
    if (!active) {
      this.joystickX = 0;
      this.joystickY = 0;
      this.joystickMag = 0;
      this.joystickAngle = null;
      this.lastTouchInputMs = performance.now();
      return;
    }
    this.pointerActive = false;
    this.lastTouchInputMs = performance.now();
    this.joystickX = clamp(nx, -1, 1);
    this.joystickY = clamp(ny, -1, 1);
    const magSq = this.joystickX * this.joystickX + this.joystickY * this.joystickY;
    // Allow low-sensitivity curved vectors near the inner deadzone edge to steer smoothly
    if (magSq > 0.0004) {
      this.joystickMag = clamp(Math.sqrt(magSq), 0, 1);
      this.joystickAngle = Math.atan2(this.joystickY, this.joystickX);
    } else {
      this.joystickMag = 0;
    }
  }

  setJoystickAngle(angle: number | null): void {
    this.joystickAngle = angle;
    this.joystickActive = angle !== null;
    if (angle !== null) {
      this.joystickX = Math.cos(angle);
      this.joystickY = Math.sin(angle);
      this.joystickMag = 1;
      this.pointerActive = false;
      this.lastTouchInputMs = performance.now();
    } else {
      this.joystickX = 0;
      this.joystickY = 0;
      this.joystickMag = 0;
    }
  }

  /** Triggers a brief forward tactical lunge burst (6.5s cooldown) for pro cut-offs & escapes. */
  triggerDash(): boolean {
    if (this.paused || this.awaitingRevive || !this.player?.alive) return false;
    if (this.dashCooldownTimer > 0 || this.dashActiveTimer > 0) return false;
    this.dashActiveTimer = this.DASH_DURATION;
    this.dashCooldownTimer = this.DASH_COOLDOWN;
    this.player.shieldTime = Math.max(this.player.shieldTime, 0.28);
    const head = this.player.segments[0];
    this.spawnBurst(head.x, head.y, '#45e6ff', 10, false);
    this.spawnPopup(head.x, head.y - 16, 'DASH!', '#45e6ff', 1.15);
    soundEngine.playPotion();
    haptics.boostStart();
    this.pushHudSnapshot();
    return true;
  }

  private getComboMultiplier(): number {
    if (this.comboCount >= 42) return 2.5;
    if (this.comboCount >= 26) return 2.0;
    if (this.comboCount >= 14) return 1.5;
    if (this.comboCount >= 6) return 1.2;
    return 1.0;
  }

  setTouchBoost(active: boolean): void {
    this.touchBoost = active;
    this.pointerActive = false;
    this.lastTouchInputMs = performance.now();
  }

  triggerEmote(): void {
    if (this.save.emote === 'none') return;
    this.activeEmote = this.save.emote;
    this.emoteTimer = 2.6;
    soundEngine.playClick();
  }

  activateQuickPotion(type: 'magnet' | 'speed' | 'zoom'): void {
    if (!this.player || !this.player.alive || this.paused) return;
    if (this.save.inventory[type] <= 0) {
      const head = this.player.segments[0];
      if (head) {
        this.spawnPopup(head.x, head.y - 18, `NO ${type.toUpperCase()}!`, '#ffd166', 0.92);
      }
      soundEngine.playClick();
      return;
    }
    this.grantPotion(this.player, type);
    this.callbacks.onConsumeQuickPotion(type);
    soundEngine.playPotion();
    haptics.pickup();
    this.pushHudSnapshot();
  }

  exportReplay(): ReplayRecording | null {
    return this.replayBuffer.exportRecording();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.renderLoop.markDirty();
    if (!paused) {
      this.renderLoop.resetClock();
    }
  }

  revivePlayer(): void {
    if (!this.awaitingRevive || this.revivedAlready) return;
    this.revivedAlready = true;
    this.awaitingRevive = false;
    this.paused = false;

    // Randomly lower points by 40% to 60% on rebirth (never more than 60%)
    const lossPct = 0.4 + Math.random() * 0.2;
    const lossLabel = Math.round(lossPct * 100);
    const keptMass = Math.max(15, Math.floor(this.player.mass * (1 - lossPct)));
    const keptCoins = this.isCoinMode
      ? Math.max(0, Math.floor(this.player.coins * (1 - lossPct)))
      : this.player.coins;
    const angle = this.player.angle;
    const spawn = this.findSafeSpawn(260);
    const segCount = this.massToSegmentCount(keptMass);
    const radius = this.massToRadius(keptMass);
    const spacing = radius * 0.44;

    this.player.segments = [];
    for (let i = 0; i < segCount; i++) {
      this.player.segments.push({
        x: spawn.x - Math.cos(angle) * i * spacing,
        y: spawn.y - Math.sin(angle) * i * spacing,
      });
    }
    this.player.mass = keptMass;
    this.player.coins = keptCoins;
    this.player.radius = radius;
    this.player.alive = true;
    this.player.shieldTime = 3.6;
    this.player.boosting = false;
    this.camX = spawn.x;
    this.camY = spawn.y;
    this.renderLoop.resetClock();
    this.renderLoop.markDirty();
    soundEngine.playPotion();
    this.spawnBurst(spawn.x, spawn.y, '#5cff47', 16, false);
    this.spawnPopup(spawn.x, spawn.y - 26, `REBIRTH! -${lossLabel}% PTS`, '#ffe838', 1.3);
  }

  start(): void {
    if (this.renderLoop.isRunning) return;
    this.pushHudSnapshot();
    this.renderLoop.start();
  }

  destroy(): void {
    this.renderLoop.stop();
    if (this.renderWorker) {
      try {
        this.renderWorker.postMessage({ type: 'dispose' } satisfies WorkerInMessage);
        this.renderWorker.terminate();
      } catch {
        // Ignore worker teardown errors
      }
      this.renderWorker = null;
      this.registeredWorkerStyles.clear();
    }
    this.renderBuffer?.dispose();
    this.flushStats();
    this.replayBuffer.clear();
    this.perfListeners.clear();
    haptics.cancel();
    this.unbindEvents();
  }

  private resolvePlayerSkin(): WormSkin {
    const base = getSkinById(this.save.selectedSkinId);
    const c = this.save.customAppearance;
    const headAccessory =
      c.accessory && c.accessory !== 'none' ? c.accessory : base.headAccessory;
    if (base.id === 'mony') {
      return {
        ...base,
        primary: c.color,
        secondary: c.secondary,
        pattern: c.pattern,
        eyeStyle: c.eyeStyle,
        mouthStyle: c.mouthStyle,
        headAccessory,
      };
    }
    if (headAccessory !== base.headAccessory) {
      return { ...base, headAccessory };
    }
    return base;
  }

  private getPlayerSkinBonuses() {
    const lv = this.save.skinLevels?.[this.save.selectedSkinId] || 1;
    return getSkinBonuses(lv);
  }

  private initWorld(): void {
    // Pre-bake seamless offscreen floor tile sheet once for fast drawImage blitting
    this.renderBuffer?.prepareFloorTheme(this.arenaTheme);
    if (this.renderWorker) {
      this.renderWorker.postMessage({
        type: 'theme',
        arenaTheme: this.arenaTheme,
        foodTheme: this.foodTheme,
      } satisfies WorkerInMessage);
    }

    this.obstacles = [];
    if (this.isDungeon) {
      // Spawn iconic dungeon W-rune boulders & spiked logs like screenshots 4 & 5
      for (let i = 0; i < 16; i++) {
        const x = (Math.random() - 0.5) * (WORLD_SIZE - 900);
        const y = (Math.random() - 0.5) * (WORLD_SIZE - 900);
        if (Math.hypot(x, y) < 380) continue; // Keep center spawn clear
        if (this.obstacles.some((o) => Math.hypot(o.x - x, o.y - y) < 340)) continue;
        this.obstacles.push({
          x,
          y,
          radius: i % 2 === 0 ? 64 : 56,
          kind: i % 2 === 0 ? 'rock' : 'log',
        });
      }
    }

    this.replayBuffer.clear();
    this.replayBuffer.setMeta(
      WORLD_SIZE,
      this.arenaTheme,
      this.foodTheme,
      this.obstacles.map((o) => ({ x: o.x, y: o.y, radius: o.radius, kind: o.kind }))
    );

    // Create player worm at safe center with upgraded skin bonuses
    const playerSkin = this.resolvePlayerSkin();
    const skinBonuses = this.getPlayerSkinBonuses();
    this.player = this.createWorm(
      this.save.nickname || 'You',
      true,
      playerSkin,
      0,
      0,
      15 + skinBonuses.bonusStartMass
    );
    this.player.shieldTime = playerSkin.ability?.kind === 'ghost_start' ? 6.1 : 2.6;
    // Grant a short starter perk if skin has perks!
    if (playerSkin.perks.length > 0) {
      const perk = playerSkin.perks[0];
      this.grantPotion(this.player, perk, 8 + skinBonuses.perkExtraSec);
    }
    this.worms = [this.player];

    // Shuffle fresh unique real player names for every match and pick arena size <= 130
    this.shuffleNameDeck();
    this.baseArenaPop = 96 + Math.floor(Math.random() * 35); // 96..130 snakes

    // Create ambient distant leaderboard titans with fresh names every match
    this.ambientLeaders = [];
    for (let idx = 0; idx < 6; idx++) {
      const name = this.nextUniqueBotName();
      const base = this.isCoinMode
        ? 110 + (6 - idx) * 9
        : [145000, 98000, 74000, 52000, 31000, 14500][idx];
      this.ambientLeaders.push({
        name,
        score: base + Math.floor(Math.random() * (this.isCoinMode ? 12 : 4500)),
        growthPerSec: this.isCoinMode ? 0.15 + Math.random() * 0.25 : 40 + Math.random() * 80,
      });
    }

    // Spawn live AI bots with diverse sizes & skins
    for (let i = 0; i < this.targetBotCount; i++) {
      this.spawnBot(true);
    }

    // Populate initial food, coins, potions, chests
    this.foods = [];
    for (let i = 0; i < this.targetFoodCount; i++) {
      this.spawnRandomFood(false);
    }
    for (let i = 0; i < this.targetCoinCount; i++) {
      this.spawnRandomFood(true);
    }

    this.potions = [];
    for (let i = 0; i < this.targetPotionCount; i++) {
      this.spawnRandomPotion();
    }

    this.chests = [];
    for (let i = 0; i < this.targetChestCount; i++) {
      this.spawnRandomChest();
    }

    this.rollNextMission();
  }

  private rollNextMission(): void {
    const roll = Math.floor(Math.random() * 4);
    if (roll === 0) {
      this.mission = {
        kind: 'coins',
        label: 'Collect 5 coins',
        current: 0,
        target: 5,
        timeLeft: 180,
        totalTime: 180,
        rewardCoins: 35,
      };
    } else if (roll === 1) {
      this.mission = {
        kind: 'food',
        label: 'Eat 40 treats',
        current: 0,
        target: 40,
        timeLeft: 120,
        totalTime: 120,
        rewardCoins: 30,
      };
    } else if (roll === 2) {
      this.mission = {
        kind: 'kills',
        label: 'Defeat 2 worms',
        current: 0,
        target: 2,
        timeLeft: 180,
        totalTime: 180,
        rewardCoins: 55,
      };
    } else {
      this.mission = {
        kind: 'potions',
        label: 'Drink 2 potions',
        current: 0,
        target: 2,
        timeLeft: 150,
        totalTime: 150,
        rewardCoins: 40,
      };
    }
  }

  private advanceMission(kind: MissionState['kind'], amount: number): void {
    if (!this.mission || this.mission.kind !== kind) return;
    this.mission.current += amount;
    if (this.mission.current >= this.mission.target) {
      const reward = this.mission.rewardCoins;
      this.coinsCollected += reward;
      this.player.coins += reward;
      this.statDelta.coins += reward;
      soundEngine.playChest();
      this.missionToast = {
        id: this.toastSeq++,
        text: `Mission complete! +${reward} coins`,
        ttl: 2.8,
      };
      this.spawnBurst(this.player.segments[0].x, this.player.segments[0].y, '#ffd426', 14, true);
      this.rollNextMission();
    }
  }

  private massToRadius(mass: number): number {
    return clamp(9.2 + Math.pow(Math.max(10, mass), 0.31) * 1.15, 11.2, 42);
  }

  private massToSegmentCount(mass: number): number {
    // Starts small & nimble like Worms Zone.io; capped for silky 60fps on low-end phones
    return Math.floor(clamp(8 + Math.pow(Math.max(10, mass), 0.48) * 1.75, 13, 175));
  }

  private findSafeSpawn(minDistFromPlayer = 480): Vec2 {
    for (let attempt = 0; attempt < 25; attempt++) {
      const margin = 320;
      const x = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
      const y = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
      if (this.player && this.player.alive) {
        const ph = this.player.segments[0];
        if (Math.hypot(x - ph.x, y - ph.y) < minDistFromPlayer) continue;
      }
      if (this.obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < o.radius + 120)) continue;
      return { x, y };
    }
    return { x: (Math.random() - 0.5) * 1400, y: (Math.random() - 0.5) * 1400 };
  }

  private createWorm(
    name: string,
    isPlayer: boolean,
    skin: WormSkin,
    x: number,
    y: number,
    mass: number
  ): WormEntity {
    const angle = Math.random() * Math.PI * 2;
    const radius = this.massToRadius(mass);
    const segCount = this.massToSegmentCount(mass);
    const spacing = radius * 0.44;
    const segments: Vec2[] = [];
    for (let i = 0; i < segCount; i++) {
      segments.push({
        x: x - Math.cos(angle) * i * spacing,
        y: y - Math.sin(angle) * i * spacing,
      });
    }
    const stampKey = `${skin.id}_${skin.primary}_${skin.secondary}_${skin.pattern}`;
    const stamps = getWormSegmentStamps(
      stampKey,
      skin.primary,
      skin.secondary,
      skin.accent,
      skin.pattern
    );

    const roll = Math.random();
    const aiBehavior: AiBehavior =
      roll < 0.32 ? 'aggressive' : roll < 0.68 ? 'cautious' : 'forager';
    const aiPersonality =
      aiBehavior === 'aggressive'
        ? 0.72 + Math.random() * 0.28
        : aiBehavior === 'cautious'
          ? Math.random() * 0.3
          : 0.35 + Math.random() * 0.3;
    let primaryTrailHex = skin.primary;
    let boostTrailHex = skin.accent || '#ffe838';
    if (isPlayer) {
      const styleId = this.save.customAppearance.trailStyle;
      const customStyle = styleId ? TRAIL_STYLES.find((s) => s.id === styleId) : undefined;
      if (customStyle && customStyle.id !== 'default') {
        primaryTrailHex = customStyle.primary;
        boostTrailHex = customStyle.boost;
      }
    }
    const trailColorIdx = this.trailPool.registerColor(primaryTrailHex);
    const boostTrailColorIdx = this.trailPool.registerColor(boostTrailHex);

    return {
      id: this.nextId++,
      name,
      isPlayer,
      skin,
      stampKey,
      stamps,
      segments,
      angle,
      targetAngle: angle,
      mass,
      coins: isPlayer ? 0 : Math.floor(Math.random() * (this.isCoinMode ? 85 : 15)),
      radius,
      boosting: false,
      boostShedAccum: 0,
      alive: true,
      shieldTime: 1.5,
      chomp: 0,
      aiBehavior,
      aiTurnTimer: 0.25 + Math.random() * 0.75,
      aiWanderAngle: angle,
      aiBoostTimer: 0,
      aiPersonality,
      trailAccum: Math.random() * 0.08,
      trailColorIdx,
      boostTrailColorIdx,
      killedById: -1,
      buffs: {},
    };
  }

  private spawnBot(initial = false): void {
    let pos = this.findSafeSpawn(initial ? 380 : 680);
    // Keep ~45% of bots in an active mid-range ring around the player so the arena feels lively
    if (this.player && this.player.alive && Math.random() < 0.45) {
      const ph = this.player.segments[0];
      const ang = Math.random() * Math.PI * 2;
      const dist = (initial ? 420 : 720) + Math.random() * 780;
      const rx = clamp(ph.x + Math.cos(ang) * dist, -HALF_WORLD + 320, HALF_WORLD - 320);
      const ry = clamp(ph.y + Math.sin(ang) * dist, -HALF_WORLD + 320, HALF_WORLD - 320);
      const blocked = this.obstacles.some(
        (o) => Math.hypot(rx - o.x, ry - o.y) < o.radius + 120
      );
      if (!blocked) {
        pos = { x: rx, y: ry };
      }
    }
    const skin = WORM_SKINS[Math.floor(Math.random() * WORM_SKINS.length)];
    const name = this.nextUniqueBotName();
    const tier = Math.random();
    let mass = 20 + Math.random() * 140;
    if (initial && tier > 0.88) mass = 1200 + Math.random() * 4200;
    else if (initial && tier > 0.6) mass = 240 + Math.random() * 820;
    this.worms.push(this.createWorm(name, false, skin, pos.x, pos.y, mass));
  }

  private shuffleNameDeck(): void {
    const deck = BOT_NAMES.slice();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    this.nameDeck = deck;
    this.nameDeckIdx = 0;
  }

  private nextUniqueBotName(): string {
    const used = new Set<string>();
    const playerLower = (this.save.nickname || '').trim().toLowerCase();
    if (playerLower) used.add(playerLower);
    for (let i = 0; i < this.ambientLeaders.length; i++) {
      used.add(this.ambientLeaders[i].name.toLowerCase());
    }
    for (let i = 0; i < this.worms.length; i++) {
      used.add(this.worms[i].name.toLowerCase());
    }

    for (let attempt = 0; attempt < BOT_NAMES.length + 4; attempt++) {
      if (this.nameDeckIdx >= this.nameDeck.length) {
        this.shuffleNameDeck();
      }
      const candidate = this.nameDeck[this.nameDeckIdx++];
      if (candidate && !used.has(candidate.toLowerCase())) {
        return candidate;
      }
    }
    const base = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)] || 'Player';
    return `${base}${10 + Math.floor(Math.random() * 89)}`;
  }

  private spawnRandomFood(isCoin: boolean): void {
    const margin = 90;
    let x = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    let y = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    if (this.obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < o.radius + 36)) {
      x += 120;
      y += 120;
    }
    const sprites = getSprites();
    const listLen = sprites.foods[this.foodTheme].length;
    const isBigCoin = isCoin && (this.isDungeon ? Math.random() < 0.25 : Math.random() < 0.14);
    this.foods.push({
      id: this.nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      value: isCoin ? (isBigCoin ? 5 : 1) : 5 + Math.floor(Math.random() * 6),
      spriteIdx: Math.floor(Math.random() * listLen),
      scale: isCoin ? (isBigCoin ? 1.15 : 0.85) : 0.72 + Math.random() * 0.42,
      isCoin,
      isBigCoin,
      isCorpse: false,
      bobPhase: Math.random() * Math.PI * 2,
      age: 0,
      alive: true,
      magnetTargetId: -1,
    });
  }

  private spawnRandomPotion(): void {
    const margin = 200;
    const x = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    const y = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    const type = POTION_LIST[Math.floor(Math.random() * POTION_LIST.length)];
    this.potions.push({
      id: this.nextId++,
      x,
      y,
      type,
      bobPhase: Math.random() * Math.PI * 2,
      alive: true,
    });
  }

  private spawnRandomChest(): void {
    const margin = 260;
    const x = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    const y = (Math.random() - 0.5) * (WORLD_SIZE - margin * 2);
    this.chests.push({
      id: this.nextId++,
      x,
      y,
      bobPhase: Math.random() * Math.PI * 2,
      alive: true,
    });
  }

  private grantPotion(worm: WormEntity, type: PotionType, overrideSec?: number): void {
    const info = POTION_INFO[type];
    const lvl = worm.isPlayer ? this.save.potionLevels[type] || 0 : 0;
    const perkBonus = worm.skin.perks.includes(type) ? 3 : 0;
    const abilityMult = worm.skin.ability?.kind === 'potion_master' ? 1.4 : 1;
    const duration = (overrideSec ?? info.baseSec + lvl * 2 + perkBonus) * abilityMult;
    worm.buffs[type] = { remaining: duration, total: duration };
  }

  private spawnBurst(x: number, y: number, color: string, count: number, isCoin: boolean): void {
    if (this.highPerfMode) return;
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const spd = 65 + Math.random() * 220;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd;
      p.size = isCoin ? 14 + Math.random() * 10 : 4 + Math.random() * 6;
      p.color = color;
      p.life = 0;
      p.maxLife = isCoin ? 0.55 + Math.random() * 0.35 : 0.3 + Math.random() * 0.32;
      p.isCoin = isCoin;
      spawned++;
    }
  }

  private spawnPopup(x: number, y: number, text: string, color: string, scale = 1): void {
    if (!this.save.settings.showOverlay) return;
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      if (pop.active) continue;
      pop.active = true;
      pop.x = x + (Math.random() - 0.5) * 18;
      pop.y = y - 10;
      pop.vy = -52;
      pop.text = text;
      pop.color = color;
      pop.life = 0;
      pop.maxLife = 0.72;
      pop.scale = scale;
      return;
    }
  }

  private explodeWorm(worm: WormEntity, killer: WormEntity | null): void {
    worm.alive = false;
    const sprites = getSprites();
    const listLen = sprites.foods[this.foodTheme].length;

    // Convert spine into juicy food trail (like screenshot 12)
    const step = Math.max(1, Math.floor(worm.segments.length / 42));
    const totalDropMass = Math.max(40, worm.mass * 0.65);
    const dropCount = Math.ceil(worm.segments.length / step);
    const valPerDrop = clamp(Math.round(totalDropMass / dropCount), 10, 95);

    for (let i = 0; i < worm.segments.length; i += step) {
      const seg = worm.segments[i];
      const jitter = worm.radius * 0.65;
      const dropCoin = this.isCoinMode ? i % (step * 2) === 0 : i % (step * 5) === 0;
      this.foods.push({
        id: this.nextId++,
        x: clamp(seg.x + (Math.random() - 0.5) * jitter, -HALF_WORLD + 40, HALF_WORLD - 40),
        y: clamp(seg.y + (Math.random() - 0.5) * jitter, -HALF_WORLD + 40, HALF_WORLD - 40),
        vx: (Math.random() - 0.5) * 90,
        vy: (Math.random() - 0.5) * 90,
        value: dropCoin ? 2 : valPerDrop,
        spriteIdx: Math.floor(Math.random() * listLen),
        scale: dropCoin ? 1.05 : clamp(0.95 + valPerDrop * 0.008, 0.95, 1.45),
        isCoin: dropCoin,
        isBigCoin: dropCoin && Math.random() < 0.28,
        isCorpse: true,
        bobPhase: Math.random() * Math.PI * 2,
        age: 0,
        alive: true,
        magnetTargetId: -1,
      });
    }

    const head = worm.segments[0];
    this.spawnBurst(head.x, head.y, worm.skin.primary, 16, false);

    if (killer && killer.isPlayer && !worm.isPlayer) {
      this.defeatedCount++;
      this.statDelta.kills++;
      this.advanceMission('kills', 1);
      this.hitstopTimer = 0.04;
      this.shakeTime = 0.22;
      this.shakeMag = 7;
      soundEngine.playKill();
      haptics.kill();
      if (killer.skin.ability?.kind === 'ghost_start') {
        killer.shieldTime = Math.max(killer.shieldTime, 1.8);
      }
      // Kill Streak escalation bonus
      this.killStreak = this.killStreakTimer > 0 ? this.killStreak + 1 : 1;
      this.killStreakTimer = 12.0;
      let streakLabel = '+1 You defeated the worm!';
      let popupText = 'KO!';
      let bonusCoins = 0;
      if (this.killStreak === 2) {
        bonusCoins = 15;
        streakLabel = `DOUBLE KILL! +${bonusCoins} coins`;
        popupText = 'DOUBLE KO!';
      } else if (this.killStreak === 3) {
        bonusCoins = 30;
        streakLabel = `TRIPLE KILL! +${bonusCoins} coins`;
        popupText = 'TRIPLE KO!';
      } else if (this.killStreak === 4) {
        bonusCoins = 50;
        streakLabel = `MEGA KILL! +${bonusCoins} coins`;
        popupText = 'MEGA KO!';
      } else if (this.killStreak >= 5) {
        bonusCoins = 80;
        streakLabel = `GODLIKE ×${this.killStreak}! +${bonusCoins} coins`;
        popupText = `GODLIKE ×${this.killStreak}!`;
      }
      if (bonusCoins > 0) {
        this.coinsCollected += bonusCoins;
        this.player.coins += bonusCoins;
        this.statDelta.coins += bonusCoins;
        this.advanceMission('coins', bonusCoins);
        killer.shieldTime = Math.max(killer.shieldTime, 0.65);
      }
      this.killToast = {
        id: this.toastSeq++,
        text: streakLabel,
        ttl: 2.8,
      };
      this.spawnPopup(head.x, head.y, popupText, bonusCoins > 0 ? '#ff9f1a' : '#ffe838', bonusCoins > 0 ? 1.5 : 1.35);
    }

    if (worm.isPlayer) {
      this.hitstopTimer = 0.06;
      this.shakeTime = 0.35;
      this.shakeMag = 12;
      soundEngine.playDeath();
      haptics.collision();
      this.captureReplayFrame();
      this.endRun(false);
    }
  }

  private openChest(chest: ChestPickup, worm: WormEntity): void {
    chest.alive = false;
    const coinMult = this.mode === 'goldrush' ? 2 : 1;
    const burstCoins = (this.isDungeon ? 16 : 10) * coinMult;
    for (let i = 0; i < burstCoins; i++) {
      const a = (i * Math.PI * 2) / burstCoins + Math.random() * 0.3;
      const spd = 110 + Math.random() * 210;
      const big = i % 3 === 0;
      this.foods.push({
        id: this.nextId++,
        x: chest.x,
        y: chest.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        value: big ? 3 : 1,
        spriteIdx: 0,
        scale: big ? 1.25 : 0.95,
        isCoin: true,
        isBigCoin: big,
        isCorpse: true,
        bobPhase: Math.random() * Math.PI * 2,
        age: 0,
        alive: true,
        magnetTargetId: worm.isPlayer ? worm.id : -1,
      });
    }
    this.spawnBurst(chest.x, chest.y, '#ffd426', 18, true);
    if (worm.isPlayer) {
      this.statDelta.chests++;
      this.shakeTime = 0.18;
      this.shakeMag = 6;
      soundEngine.playChest();
      haptics.reward();
      this.spawnPopup(chest.x, chest.y, 'TREASURE!', '#ffe838', 1.35);
    }
  }

  private endRun(isTimeUp: boolean): void {
    this.flushStats();
    const { rank } = this.computeLeaderboard();
    const skinBonuses = this.getPlayerSkinBonuses();
    const rewardMult = 1 + skinBonuses.scoreBonusPct / 100;
    const mass = Math.floor(this.player.mass);
    const xpEarned = Math.max(
      15,
      Math.floor(
        (mass * 0.018 + this.defeatedCount * 28 + this.lifetimeSec * 0.8 + this.coinsCollected * 2) *
          rewardMult
      )
    );
    const rankingBonus = Math.max(1, Math.floor((125 - Math.min(124, rank)) * 0.25 * rewardMult));
    const timeBonus = Math.max(2, Math.floor(this.lifetimeSec * 0.25 * rewardMult));
    const killBonus = Math.floor(this.defeatedCount * 3 * rewardMult);
    const totalBonusCoins = rankingBonus + timeBonus + killBonus;

    const canRevive = !isTimeUp && !this.revivedAlready && this.lifetimeSec >= 8;
    if (canRevive) {
      this.awaitingRevive = true;
    } else {
      this.paused = true;
    }

    this.callbacks.onRunEnded({
      mode: this.mode,
      rank,
      mass,
      coinsCollected: this.coinsCollected,
      defeated: this.defeatedCount,
      lifetimeSec: Math.floor(this.lifetimeSec),
      xpEarned,
      rankingBonus,
      timeBonus,
      killBonus,
      totalBonusCoins,
      canRevive,
      revivedAlready: this.revivedAlready,
      isTimeUp,
    });
  }

  private flushStats(): void {
    const d = this.statDelta;
    if (d.food || d.coins || d.chests || d.potions || d.kills) {
      this.callbacks.onStatIncrement({ ...d });
      d.food = 0;
      d.coins = 0;
      d.chests = 0;
      d.potions = 0;
      d.kills = 0;
    }
  }

  private update(dt: number): void {
    this.worldTime += dt;
    this.frameIndex = (this.frameIndex + 1) & 0x3fffffff;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      return;
    }

    this.lifetimeSec += dt;
    if (this.timeRemainingSec !== null) {
      this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
      if (this.timeRemainingSec <= 0 && this.player.alive) {
        this.endRun(true);
        return;
      }
    }

    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      if (this.emoteTimer <= 0) this.activeEmote = 'none';
    }
    if (this.killToast) {
      this.killToast.ttl -= dt;
      if (this.killToast.ttl <= 0) this.killToast = null;
    }
    if (this.missionToast) {
      this.missionToast.ttl -= dt;
      if (this.missionToast.ttl <= 0) this.missionToast = null;
    }
    if (this.mission) {
      this.mission.timeLeft -= dt;
      if (this.mission.timeLeft <= 0) {
        this.rollNextMission();
      }
    }

    // Advanced mechanic timers (combo decay, kill streak window, dash burst, slipstream)
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.comboTimer = 0;
      }
    }
    if (this.killStreakTimer > 0) {
      this.killStreakTimer -= dt;
      if (this.killStreakTimer <= 0) {
        this.killStreak = 0;
        this.killStreakTimer = 0;
      }
    }
    if (this.dashActiveTimer > 0) {
      this.dashActiveTimer = Math.max(0, this.dashActiveTimer - dt);
    }
    if (this.dashCooldownTimer > 0) {
      this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - dt);
    }
    if (this.nearMissCooldown > 0) {
      this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    }

    // Staggered Slipstream Draft & Near-Miss Adrenaline check (every 4th frame, O(nearby))
    if (this.player.alive && (this.frameIndex & 3) === 0) {
      const pHead = this.player.segments[0];
      const pRad = this.player.radius;
      const draftOuterSq = (pRad + 98) * (pRad + 98);
      const nearMissOuterSq = (pRad + 34) * (pRad + 34);
      let drafting = false;
      let grazed = false;

      for (let wIdx = 0; wIdx < this.worms.length; wIdx++) {
        const bot = this.worms[wIdx];
        if (!bot.alive || bot.isPlayer) continue;
        const bSegs = bot.segments;
        const step = bSegs.length > 24 ? 3 : 2;
        for (let s = 1; s < bSegs.length; s += step) {
          const seg = bSegs[s];
          const dx = seg.x - pHead.x;
          const dy = seg.y - pHead.y;
          const d2 = dx * dx + dy * dy;
          if (d2 <= draftOuterSq) {
            drafting = true;
            const minSafe = pRad + bot.radius + 4;
            if (d2 <= nearMissOuterSq && d2 > minSafe * minSafe * 0.6) {
              grazed = true;
            }
            break;
          }
        }
        if (grazed) break;
      }

      if (drafting) {
        this.slipstreamCharge = Math.min(100, this.slipstreamCharge + dt * 4 * 46);
      } else {
        this.slipstreamCharge = Math.max(0, this.slipstreamCharge - dt * 4 * 28);
      }

      if (
        grazed &&
        this.nearMissCooldown <= 0 &&
        (this.player.boosting || this.dashActiveTimer > 0)
      ) {
        this.nearMissCooldown = 3.0;
        const bonusMass = 12;
        const bonusCoins = 2;
        this.player.mass += bonusMass;
        this.player.coins += bonusCoins;
        this.coinsCollected += bonusCoins;
        this.statDelta.coins += bonusCoins;
        this.dashCooldownTimer = Math.max(0, this.dashCooldownTimer - 1.2);
        this.spawnPopup(pHead.x, pHead.y - 20, 'CLOSE CALL! +12', '#45e6ff', 1.15);
      }
    }

    // Ambient distant leaders fluctuate gently
    for (let i = 0; i < this.ambientLeaders.length; i++) {
      this.ambientLeaders[i].score += this.ambientLeaders[i].growthPerSec * dt;
    }

    // 1. Rebuild spatial grids
    this.foodGrid.clear();
    for (let i = 0; i < this.foods.length; i++) {
      const f = this.foods[i];
      if (!f.alive) continue;
      if (f.vx !== 0 || f.vy !== 0) {
        f.x = clamp(f.x + f.vx * dt, -HALF_WORLD + 30, HALF_WORLD - 30);
        f.y = clamp(f.y + f.vy * dt, -HALF_WORLD + 30, HALF_WORLD - 30);
        const drag = Math.exp(-5.5 * dt);
        f.vx *= drag;
        f.vy *= drag;
        if (Math.abs(f.vx) < 1 && Math.abs(f.vy) < 1) {
          f.vx = 0;
          f.vy = 0;
        }
      }
      if (f.isCorpse) {
        f.age += dt;
        if (f.age > 34) {
          f.alive = false;
          continue;
        }
      }
      this.foodGrid.insert(f.x, f.y, f);
    }

    this.segGrid.clear();
    this.segRefCursor = 0;
    for (let w = 0; w < this.worms.length; w++) {
      const worm = this.worms[w];
      if (!worm.alive) continue;
      // Insert every 2nd segment using pre-allocated pooled SegRef objects (zero GC spikes!)
      const r = worm.radius;
      const segs = worm.segments;
      const sLen = segs.length;
      const stride = this.lowPerfMode && sLen > 90 ? 3 : 2;
      for (let s = 1; s < sLen; s += stride) {
        const pt = segs[s];
        let ref = this.segRefPool[this.segRefCursor];
        if (!ref) {
          ref = { wormId: worm.id, x: pt.x, y: pt.y, r };
          this.segRefPool.push(ref);
        } else {
          ref.wormId = worm.id;
          ref.x = pt.x;
          ref.y = pt.y;
          ref.r = r;
        }
        this.segRefCursor++;
        this.segGrid.insert(pt.x, pt.y, ref);
      }
    }

    // 2. Update player input steering
    if (this.player.alive) {
      this.updatePlayerInput();
    }

    // 3. Update all worms
    for (let w = 0; w < this.worms.length; w++) {
      const worm = this.worms[w];
      if (!worm.alive) continue;

      if (worm.shieldTime > 0) worm.shieldTime = Math.max(0, worm.shieldTime - dt);
      if (worm.chomp > 0) worm.chomp = Math.max(0, worm.chomp - dt * 5.2);

      // Tick buffs
      for (const key of POTION_LIST) {
        const b = worm.buffs[key];
        if (!b) continue;
        b.remaining -= dt;
        if (b.remaining <= 0) {
          delete worm.buffs[key];
        }
      }

      if (!worm.isPlayer) {
        this.updateBotAI(worm, dt);
      }

      // Smooth frame-rate-independent angular interpolation with -PI..PI wrapping
      // and hard maximum turning speed cap (prevents instant 180-degree reversals)
      const hasMobility = Boolean(worm.buffs.mobility);
      const sizeTurnFactor = clamp(1.14 - (worm.radius - 11.5) * 0.014, 0.62, 1.14);
      const turnUpgradeMult = worm.isPlayer
        ? 1 + this.getPlayerSkinBonuses().turnBoostPct / 100
        : 1;
      const razorTurnMult = worm.skin.ability?.kind === 'razor_turn' ? 1.18 : 1;
      const sens = clamp(this.save.settings.joystickSensitivity ?? 1, 0.4, 2.0);
      const isJoyPlayer = worm.isPlayer && this.joystickActive && this.joystickMag > 0.01;
      const joyTurnCapMult = isJoyPlayer
        ? clamp(0.86 + 0.14 * this.joystickMag, 0.86, 1.0) * clamp(0.92 + 0.12 * sens, 0.88, 1.18)
        : 1;
      const joySmoothMult = isJoyPlayer
        ? clamp(0.82 + 0.28 * this.joystickMag, 0.82, 1.1) * clamp(0.85 + 0.35 * sens, 0.78, 1.45)
        : 1;
      const maxTurnSpeed =
        (hasMobility ? MOBILITY_TURN_SPEED_RAD : MAX_TURN_SPEED_RAD) *
        sizeTurnFactor *
        turnUpgradeMult *
        razorTurnMult *
        joyTurnCapMult;
      const diff = normalizeAngle(worm.targetAngle - worm.angle);
      const smoothFactor = 1 - Math.exp(-ANGLE_SMOOTH_RATE * joySmoothMult * dt);
      const desiredStep = diff * smoothFactor;
      const maxStep = maxTurnSpeed * dt;
      const clampedStep = clamp(desiredStep, -maxStep, maxStep);
      if (Math.abs(diff) <= 0.001) {
        worm.angle = normalizeAngle(worm.targetAngle);
      } else {
        worm.angle = normalizeAngle(worm.angle + clampedStep);
      }

      // Speed & boost shedding (with turbo_rush, slipstream draft, and tactical dash burst)
      const hasFreeSpeed = Boolean(worm.buffs.speed) || (worm.isPlayer && this.dashActiveTimer > 0);
      const canBoost = hasFreeSpeed || (worm.boosting && worm.mass > 12);
      const activeBoost = hasFreeSpeed || canBoost;
      const turboMult = worm.skin.ability?.kind === 'turbo_rush' ? 1.1 : 1;
      const slipMult =
        worm.isPlayer && this.slipstreamCharge >= 20
          ? 1 + (this.slipstreamCharge / 100) * 0.18
          : 1;
      const dashMult = worm.isPlayer && this.dashActiveTimer > 0 ? 1.38 : 1;
      const speed =
        BASE_SPEED * (activeBoost ? BOOST_MULT * turboMult : 1) * slipMult * dashMult;

      if (worm.boosting && !hasFreeSpeed && worm.mass > 12) {
        const drainRate = worm.skin.ability?.kind === 'boost_saver' ? 6.15 : 9.5;
        const drain = drainRate * dt;
        worm.mass = Math.max(10, worm.mass - drain);
        worm.boostShedAccum += drain;
        if (worm.boostShedAccum >= 6) {
          worm.boostShedAccum = 0;
          const tail = worm.segments[worm.segments.length - 1];
          const sprites = getSprites();
          this.foods.push({
            id: this.nextId++,
            x: tail.x + (Math.random() - 0.5) * 10,
            y: tail.y + (Math.random() - 0.5) * 10,
            vx: 0,
            vy: 0,
            value: 5,
            spriteIdx: Math.floor(Math.random() * sprites.foods[this.foodTheme].length),
            scale: 0.6,
            isCoin: false,
            isBigCoin: false,
            isCorpse: true,
            bobPhase: Math.random() * Math.PI * 2,
            age: 18,
            alive: true,
            magnetTargetId: -1,
          });
        }
      }

      // Advance head & pull spine smoothly with exact distance constraint
      worm.radius = this.massToRadius(worm.mass);
      const spacing = worm.radius * 0.44;
      const head = worm.segments[0];
      head.x += Math.cos(worm.angle) * speed * dt;
      head.y += Math.sin(worm.angle) * speed * dt;

      const segs = worm.segments;
      const segLen = segs.length;
      const spacingSq = spacing * spacing;
      for (let s = 1; s < segLen; s++) {
        const prev = segs[s - 1];
        const curr = segs[s];
        const dx = prev.x - curr.x;
        const dy = prev.y - curr.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > spacingSq) {
          const dist = Math.sqrt(d2);
          const pull = (dist - spacing) / dist;
          curr.x += dx * pull;
          curr.y += dy * pull;
        }
      }

      // Resize segment array smoothly toward target mass count
      const desiredSegs = this.massToSegmentCount(worm.mass);
      while (worm.segments.length < desiredSegs) {
        const tail = worm.segments[worm.segments.length - 1];
        worm.segments.push({ x: tail.x, y: tail.y });
      }
      if (worm.segments.length > desiredSegs + 2) {
        worm.segments.pop();
      }

      // Emit frustum-culled movement trail particles into zero-GC SoA pool
      this.emitWormTrail(worm, activeBoost, dt);

      // 4. Food & Magnet collection (with magnet_aura, coin_greed, giant_growth abilities)
      const hasMagnet = Boolean(worm.buffs.magnet);
      const basePull = hasMagnet ? 210 : 48;
      const abilityPullMult = worm.skin.ability?.kind === 'magnet_aura' ? 1.55 : 1;
      const magnetRadius = worm.radius + basePull * abilityPullMult;
      const eatRadius = worm.radius + 16;
      const nearbyFood = this.foodGrid.query(head.x, head.y, magnetRadius, this.queryFoods);

      for (let i = 0; i < nearbyFood.length; i++) {
        const f = nearbyFood[i];
        if (!f.alive) continue;
        const dx = head.x - f.x;
        const dy = head.y - f.y;
        const d2 = dx * dx + dy * dy;

        if (d2 <= eatRadius * eatRadius) {
          f.alive = false;
          worm.chomp = 1;
          if (f.isCoin) {
            const greedMult = worm.skin.ability?.kind === 'coin_greed' ? 1.35 : 1;
            const coinGain = Math.max(
              1,
              Math.round(f.value * (this.mode === 'goldrush' ? 3 : 1) * greedMult)
            );
            worm.coins += coinGain;
            worm.mass += 6 * this.scoreMult;
            if (worm.isPlayer) {
              this.coinsCollected += coinGain;
              this.statDelta.coins += coinGain;
              this.advanceMission('coins', coinGain);
              soundEngine.playCoin();
              this.spawnPopup(f.x, f.y, `+${coinGain}`, '#ffe838', f.isBigCoin ? 1.25 : 1);
            }
          } else {
            const comboMult = worm.isPlayer ? this.getComboMultiplier() : 1;
            const mult = (worm.buffs.multiplier ? 5 : 1) * this.scoreMult * comboMult;
            const corpseMult =
              f.isCorpse && worm.skin.ability?.kind === 'giant_growth' ? 1.2 : 1;
            const gained = Math.max(1, Math.round(f.value * mult * corpseMult));
            worm.mass += gained;
            if (worm.isPlayer) {
              this.comboCount += f.isCorpse ? 2 : 1;
              this.comboTimer = 2.4;
              this.statDelta.food++;
              this.advanceMission('food', 1);
              soundEngine.playEat(f.isCorpse);
              if (this.comboCount === 10 || this.comboCount === 25 || this.comboCount === 42) {
                const nextMult = this.getComboMultiplier();
                this.spawnPopup(f.x, f.y - 14, `COMBO ×${nextMult.toFixed(1)}!`, '#ffe838', 1.25);
              } else if (Math.random() < 0.65 || f.isCorpse) {
                this.spawnPopup(
                  f.x,
                  f.y,
                  `+${gained}`,
                  worm.buffs.multiplier
                    ? '#5ce1ff'
                    : comboMult >= 1.5
                      ? '#ffe838'
                      : '#72ff59',
                  gained >= 25 ? 1.15 : 0.92
                );
              }
            }
          }
        } else if (d2 <= magnetRadius * magnetRadius) {
          const dist = Math.sqrt(d2);
          const pullSpd = (hasMagnet ? 540 : 280) * dt;
          f.x += (dx / dist) * pullSpd;
          f.y += (dy / dist) * pullSpd;
        }
      }

      // 5. Potions pickup
      const potR = worm.radius + 32;
      const potR2 = potR * potR;
      for (let i = 0; i < this.potions.length; i++) {
        const p = this.potions[i];
        if (!p.alive) continue;
        const pdx = head.x - p.x;
        const pdy = head.y - p.y;
        if (pdx * pdx + pdy * pdy < potR2) {
          p.alive = false;
          this.grantPotion(worm, p.type);
          this.spawnBurst(p.x, p.y, POTION_INFO[p.type].color, 10, false);
          if (worm.isPlayer) {
            this.statDelta.potions++;
            this.advanceMission('potions', 1);
            soundEngine.playPotion();
            haptics.pickup();
            this.spawnPopup(p.x, p.y, POTION_INFO[p.type].name.toUpperCase() + '!', POTION_INFO[p.type].color, 1.15);
          }
        }
      }

      // 6. Treasure chests pickup
      const chR = worm.radius + 36;
      const chR2 = chR * chR;
      for (let i = 0; i < this.chests.length; i++) {
        const ch = this.chests[i];
        if (!ch.alive) continue;
        const cdx = head.x - ch.x;
        const cdy = head.y - ch.y;
        if (cdx * cdx + cdy * cdy < chR2) {
          this.openChest(ch, worm);
        }
      }

      // 7. Arena border collision
      const limit = HALF_WORLD - worm.radius * 0.7;
      if (Math.abs(head.x) >= limit || Math.abs(head.y) >= limit) {
        if (worm.shieldTime > 0) {
          head.x = clamp(head.x, -limit + 4, limit - 4);
          head.y = clamp(head.y, -limit + 4, limit - 4);
          worm.angle = Math.atan2(-head.y, -head.x);
          worm.targetAngle = worm.angle;
        } else {
          this.explodeWorm(worm, null);
          continue;
        }
      }

      // 8. Dungeon obstacle collision
      if (worm.shieldTime <= 0 && this.obstacles.length > 0) {
        let hitObs = false;
        for (let i = 0; i < this.obstacles.length; i++) {
          const obs = this.obstacles[i];
          const minDist = worm.radius * 0.72 + obs.radius * 0.86;
          const odx = head.x - obs.x;
          const ody = head.y - obs.y;
          if (odx * odx + ody * ody < minDist * minDist) {
            hitObs = true;
            break;
          }
        }
        if (hitObs) {
          this.explodeWorm(worm, null);
          continue;
        }
      }

      // 9. Worm-vs-worm head-to-body collision
      if (worm.shieldTime <= 0) {
        const hitSegs = this.segGrid.query(head.x, head.y, worm.radius + 48, this.querySegs);
        let killerId = -1;
        for (let i = 0; i < hitSegs.length; i++) {
          const sr = hitSegs[i];
          if (sr.wormId === worm.id) continue;
          const dx = head.x - sr.x;
          const dy = head.y - sr.y;
          const hitR = worm.radius * 0.62 + sr.r * 0.78;
          if (dx * dx + dy * dy < hitR * hitR) {
            killerId = sr.wormId;
            break;
          }
        }
        if (killerId !== -1) {
          const killer = this.worms.find((other) => other.id === killerId && other.alive) || null;
          this.explodeWorm(worm, killer);
          continue;
        }
      }
    }

    // 10. Zero-allocation in-place compaction & maintain vibrant population
    let fWrite = 0;
    let coinCount = 0;
    for (let i = 0; i < this.foods.length; i++) {
      const f = this.foods[i];
      if (f.alive) {
        this.foods[fWrite++] = f;
        if (f.isCoin) coinCount++;
      }
    }
    this.foods.length = fWrite;

    while (this.foods.length - coinCount < this.targetFoodCount) {
      this.spawnRandomFood(false);
    }
    while (coinCount < this.targetCoinCount) {
      this.spawnRandomFood(true);
      coinCount++;
    }

    let pWrite = 0;
    for (let i = 0; i < this.potions.length; i++) {
      if (this.potions[i].alive) this.potions[pWrite++] = this.potions[i];
    }
    this.potions.length = pWrite;
    while (this.potions.length < this.targetPotionCount) this.spawnRandomPotion();

    let cWrite = 0;
    for (let i = 0; i < this.chests.length; i++) {
      if (this.chests[i].alive) this.chests[cWrite++] = this.chests[i];
    }
    this.chests.length = cWrite;
    while (this.chests.length < this.targetChestCount) this.spawnRandomChest();

    let wWrite = 0;
    let botCount = 0;
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (w.alive || w.isPlayer) {
        this.worms[wWrite++] = w;
        if (!w.isPlayer) botCount++;
      }
    }
    this.worms.length = wWrite;
    if (botCount < this.targetBotCount) {
      this.spawnBot(false);
    }

    // 11. Update pooled movement trails, burst particles & popups
    this.trailPool.update(dt);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.95;
    }

    // 12. Smooth camera follow & dynamic zoom
    if (this.player.alive) {
      const head = this.player.segments[0];
      const followLerp = 1 - Math.exp(-9.5 * dt);
      this.camX += (head.x - this.camX) * followLerp;
      this.camY += (head.y - this.camY) * followLerp;

      const baseZoom = clamp(1.06 - (this.player.radius - 11.5) * 0.015, 0.54, 1.06);
      // Continuous aspect-ratio-aware FOV fit so 16:9, 19.5:9, 20:9, and 21:9 phones see a balanced arena
      const fitScale = clamp(Math.min(this.viewW / 960, this.viewH / 520), 0.64, 1.04);
      const potionZoom = this.player.buffs.zoom ? 0.7 : 1;
      const targetZoom = baseZoom * fitScale * potionZoom;
      this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-4.2 * dt));
    }

    // 13. Throttled HUD snapshot, batched stat persistence (avoids 6Hz React/localStorage stalls!), & minimap
    const hudInterval = this.lowPerfMode ? 0.28 : 0.2;
    this.hudTimer += dt;
    if (this.hudTimer >= hudInterval) {
      this.hudTimer = 0;
      this.pushHudSnapshot();
    }

    this.statFlushTimer += dt;
    if (
      this.statFlushTimer >= 2.0 ||
      this.statDelta.kills > 0 ||
      this.statDelta.chests > 0 ||
      this.statDelta.potions > 0
    ) {
      this.statFlushTimer = 0;
      this.flushStats();
    }

    const minimapInterval = this.lowPerfMode ? 0.16 : 0.1;
    this.minimapTimer += dt;
    if (this.minimapTimer >= minimapInterval) {
      this.minimapTimer = 0;
      this.renderMinimap();
    }

    // 14. Sample lightweight frame into 30-second circular replay buffer (slower cadence in low-perf mode)
    const replayInterval = this.lowPerfMode ? 0.22 : 0.12;
    if (this.replayBuffer.shouldSample(dt, replayInterval)) {
      this.captureReplayFrame();
    }
  }

  private captureReplayFrame(): void {
    const halfW = this.viewW / (2 * this.camZoom) + 180;
    const halfH = this.viewH / (2 * this.camZoom) + 180;
    const minX = this.camX - halfW;
    const maxX = this.camX + halfW;
    const minY = this.camY - halfH;
    const maxY = this.camY + halfH;

    const worms: ReplayWormFrame[] = [];
    const playerAura =
      this.save.customAppearance.auraEnabled !== false && this.getPlayerSkinBonuses().hasAura;

    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (!w.alive && !w.isPlayer) continue;
      const segs = w.segments;
      if (segs.length === 0) continue;

      // Quick check if any sampled segment is inside replay viewport
      let visible = w.isPlayer;
      if (!visible) {
        const probeStep = Math.max(1, Math.floor(segs.length / 8));
        for (let s = 0; s < segs.length; s += probeStep) {
          const pt = segs[s];
          if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
            visible = true;
            break;
          }
        }
      }
      if (!visible) continue;

      const wid = String(w.id);
      if (!this.replayBuffer.hasStyle(wid)) {
        this.replayBuffer.registerStyle({
          id: wid,
          name: w.name,
          skinId: w.skin.id,
          primary: w.skin.primary,
          secondary: w.skin.secondary,
          accent: w.skin.accent,
          pattern: w.skin.pattern,
          eyeStyle: w.skin.eyeStyle,
          mouthStyle: w.skin.mouthStyle,
          accessory: w.skin.headAccessory,
          isPlayer: w.isPlayer,
          hasAura: w.isPlayer ? playerAura : false,
        });
      }

      // Cap sampled points per worm at 42 to keep RAM ultra-low on entry-level phones
      const maxPts = 42;
      const stride = segs.length > maxPts ? (segs.length - 1) / (maxPts - 1) : 1;
      const count = segs.length > maxPts ? maxPts : segs.length;
      const pts: number[] = new Array(count * 2);
      for (let k = 0; k < count; k++) {
        const idx = k === count - 1 ? segs.length - 1 : Math.floor(k * stride);
        pts[k * 2] = Math.round(segs[idx].x);
        pts[k * 2 + 1] = Math.round(segs[idx].y);
      }

      worms.push({
        id: wid,
        r: Math.round(w.radius * 10) / 10,
        a: Math.round(w.angle * 100) / 100,
        b: Boolean(w.buffs.speed) || (w.boosting && w.mass > 12) ? 1 : 0,
        sh: w.shieldTime > 0 ? 1 : 0,
        pts,
      });
    }

    const foods: ReplayFoodFrame[] = [];
    const maxFoods = 95;
    for (let i = 0; i < this.foods.length && foods.length < maxFoods; i++) {
      const f = this.foods[i];
      if (!f.alive) continue;
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
      foods.push({
        x: Math.round(f.x),
        y: Math.round(f.y),
        si: f.spriteIdx,
        c: f.isCoin ? 1 : 0,
        s: f.isCoin ? (f.isBigCoin ? 34 : 26) : f.isCorpse ? 28 : 22,
      });
    }

    this.replayBuffer.pushFrame({
      t: this.lifetimeSec,
      camX: Math.round(this.camX),
      camY: Math.round(this.camY),
      camZoom: Math.round(this.camZoom * 1000) / 1000,
      score: Math.floor(this.player ? this.player.mass : 0),
      kills: this.defeatedCount,
      worms,
      foods,
    });
  }

  private updatePlayerInput(): void {
    // Keyboard directional override (WASD / Arrows)
    let kx = 0;
    let ky = 0;
    if (this.keysHeld.has('ArrowUp') || this.keysHeld.has('KeyW')) ky -= 1;
    if (this.keysHeld.has('ArrowDown') || this.keysHeld.has('KeyS')) ky += 1;
    if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) kx -= 1;
    if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) kx += 1;

    if (kx !== 0 || ky !== 0) {
      this.player.targetAngle = Math.atan2(ky, kx);
    } else if (this.joystickActive && this.joystickAngle !== null) {
      this.player.targetAngle = this.joystickAngle;
    } else if (this.joystickAngle !== null) {
      this.player.targetAngle = this.joystickAngle;
    } else if (this.pointerActive) {
      const head = this.player.segments[0];
      const worldX = this.camX + (this.pointerScreenX - this.viewW / 2) / this.camZoom;
      const worldY = this.camY + (this.pointerScreenY - this.viewH / 2) / this.camZoom;
      const dx = worldX - head.x;
      const dy = worldY - head.y;
      if (dx * dx + dy * dy > 16) {
        this.player.targetAngle = Math.atan2(dy, dx);
      }
    }

    const wantsBoost =
      this.keyBoost ||
      this.pointerBoost ||
      this.touchBoost ||
      this.canvasTouchBoost ||
      this.doubleTapBoostActive;
    const canEngageBoost = wantsBoost && (Boolean(this.player.buffs.speed) || this.player.mass > 12);
    if (canEngageBoost && !this.wasPlayerBoosting) {
      haptics.boostStart();
    }
    this.wasPlayerBoosting = canEngageBoost;
    this.player.boosting = canEngageBoost;
  }

  private emitWormTrail(worm: WormEntity, activeBoost: boolean, dt: number): void {
    if (this.highPerfMode) return;
    const segs = worm.segments;
    const len = segs.length;
    if (len < 2) return;

    const tail = segs[len - 1];
    // Strict viewport frustum gate so offscreen bots never spend pool slots
    const halfW = this.viewW / (2 * this.camZoom) + 120;
    const halfH = this.viewH / (2 * this.camZoom) + 120;
    const dxCam = tail.x - this.camX;
    const dyCam = tail.y - this.camY;
    if (dxCam < -halfW || dxCam > halfW || dyCam < -halfH || dyCam > halfH) return;

    const isLow = this.save.settings.quality === 'low';
    const densityRate =
      this.save.settings.particleDensity === 'ultra'
        ? 0.58
        : this.save.settings.particleDensity === 'high'
          ? 0.76
          : this.save.settings.particleDensity === 'low'
            ? 1.45
            : 1;
    // Gentle ambient shimmer when gliding; richer glowing sparks when boosting
    const emitInterval =
      (activeBoost
        ? worm.isPlayer
          ? isLow ? 0.042 : 0.026
          : isLow ? 0.075 : 0.048
        : worm.isPlayer
          ? isLow ? 0.095 : 0.062
          : isLow ? 0.19 : 0.13) * densityRate;

    worm.trailAccum += dt;
    if (worm.trailAccum < emitInterval) return;
    worm.trailAccum -= emitInterval;
    if (worm.trailAccum > emitInterval) worm.trailAccum = 0;

    const prev = segs[len - 2];
    const dirX = tail.x - prev.x;
    const dirY = tail.y - prev.y;
    const dLen = Math.hypot(dirX, dirY) || 1;
    const bx = dirX / dLen;
    const by = dirY / dLen;
    const jitter = worm.radius * (activeBoost ? 0.55 : 0.32);

    const px = tail.x + (Math.random() - 0.5) * jitter;
    const py = tail.y + (Math.random() - 0.5) * jitter;
    const drift = activeBoost ? 28 + Math.random() * 26 : 10 + Math.random() * 12;
    const pvx = bx * drift + (Math.random() - 0.5) * 14;
    const pvy = by * drift + (Math.random() - 0.5) * 14;
    const pSize = clamp(worm.radius * (activeBoost ? 0.34 : 0.24), 3.2, 11.5);
    const maxLife = activeBoost ? 0.34 + Math.random() * 0.16 : 0.42 + Math.random() * 0.18;
    const alpha = activeBoost ? 0.62 : 0.32;
    const cIdx = activeBoost && Math.random() < 0.55 ? worm.boostTrailColorIdx : worm.trailColorIdx;

    this.trailPool.spawn(px, py, pvx, pvy, pSize, maxLife, alpha, cIdx, activeBoost);

    // Extra twin flank spark on boosting player (or high-quality boosting bots)
    if (activeBoost && (worm.isPlayer || !isLow) && Math.random() < 0.45) {
      const flankIdx = Math.min(len - 1, Math.max(1, Math.floor(len * 0.55)));
      const fp = segs[flankIdx];
      const side = Math.random() < 0.5 ? 1 : -1;
      const sx = fp.x + -by * worm.radius * 0.68 * side;
      const sy = fp.y + bx * worm.radius * 0.68 * side;
      this.trailPool.spawn(
        sx,
        sy,
        bx * 18 + (Math.random() - 0.5) * 16,
        by * 18 + (Math.random() - 0.5) * 16,
        pSize * 0.72,
        0.26 + Math.random() * 0.12,
        0.5,
        worm.boostTrailColorIdx,
        true
      );
    }
  }

  private updateBotAI(bot: WormEntity, dt: number): void {
    const head = bot.segments[0];
    const behavior = bot.aiBehavior;
    const isCautious = behavior === 'cautious';
    const isAggressive = behavior === 'aggressive';
    const skill = 0.65 + bot.aiPersonality * 0.35; // 0.65..1.0 veteran mastery

    bot.aiTurnTimer -= dt;
    if (bot.aiBoostTimer > 0) {
      bot.aiBoostTimer -= dt;
      // Disciplined boost economy: never starve below 18 mass
      bot.boosting = bot.mass > 18;
    } else {
      bot.boosting = false;
    }

    // Throttle full raycasting for far off-screen bots to save huge CPU on low-end phones
    const camDx = head.x - this.camX;
    const camDy = head.y - this.camY;
    const isNearCamera = camDx * camDx + camDy * camDy < 1250 * 1250;

    // 1. Smooth anticipatory border gliding
    const speedLook = bot.boosting ? 1.32 : 1;
    const edgeBuffer = (isCautious ? 430 : isAggressive ? 290 : 350) * speedLook;
    const distWallX = HALF_WORLD - Math.abs(head.x);
    const distWallY = HALF_WORLD - Math.abs(head.y);
    const minWall = Math.min(distWallX, distWallY);
    if (minWall < edgeBuffer) {
      const inwardAngle = Math.atan2(-head.y, -head.x);
      if (minWall < 170) {
        bot.targetAngle = inwardAngle;
        if (bot.mass > 22 && Math.abs(normalizeAngle(inwardAngle - bot.angle)) > 1.1) {
          bot.aiBoostTimer = Math.max(bot.aiBoostTimer, 0.2);
          bot.boosting = true;
        }
      } else {
        const blend = normalizeAngle(inwardAngle - bot.angle);
        bot.targetAngle = normalizeAngle(bot.angle + clamp(blend, -1.15, 1.15));
      }
      return;
    }

    // 2. Urgent dungeon obstacle tangential glide
    const obsMargin = (isCautious ? 170 : 120) * speedLook;
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      const dx = head.x - obs.x;
      const dy = head.y - obs.y;
      const safeR = obs.radius + bot.radius + obsMargin;
      if (dx * dx + dy * dy < safeR * safeR) {
        const away = Math.atan2(dy, dx);
        const tangentSign = normalizeAngle(bot.angle - away) >= 0 ? 1 : -1;
        bot.targetAngle = normalizeAngle(away + tangentSign * 0.62);
        return;
      }
    }

    // Distant offscreen bots skip heavy multi-ray checks between decision ticks;
    // stagger near-camera bot ray sensing across even/odd frames to halve AI CPU on phones
    if (!isNearCamera && bot.aiTurnTimer > 0) {
      return;
    }
    if (this.lowPerfMode && bot.aiTurnTimer > 0 && (bot.id & 1) !== (this.frameIndex & 1)) {
      return;
    }

    // 3. Advanced 15-Ray Predictive Danger Sensing + Strict Safe-Distance Halo
    // (Near-camera bots ALWAYS sense every frame so they never drift into the player's body!)
    const lookScale = (isCautious ? 1.55 : isAggressive ? 1.28 : 1.42) * (bot.boosting ? 1.42 : 1);
    const lookDist = (225 + bot.radius * 3.8) * lookScale;
    const probeX = head.x + Math.cos(bot.angle) * (lookDist * 0.34);
    const probeY = head.y + Math.sin(bot.angle) * (lookDist * 0.34);
    const nearby = this.segGrid.query(probeX, probeY, lookDist * 1.12, this.querySegs);

    // Filter out the bot's OWN segments FIRST so long/coiled bots never blind themselves!
    const enemySegs = this.aiEnemySegs;
    enemySegs.length = 0;
    const maxEnemySample = this.lowPerfMode ? 44 : 72;
    const playerId = this.player?.alive ? this.player.id : -1;
    let sawPlayerSeg = false;

    for (let i = 0; i < nearby.length; i++) {
      const sr = nearby[i];
      if (sr.wormId === bot.id) continue;
      if (sr.wormId === playerId) sawPlayerSeg = true;
      enemySegs.push(sr);
      if (enemySegs.length >= maxEnemySample) break;
    }

    // Explicitly guarantee nearby PLAYER segments are always in the bot's danger buffer
    if (this.player?.alive && this.player.id !== bot.id && isNearCamera && (!sawPlayerSeg || enemySegs.length >= maxEnemySample)) {
      const pSegs = this.player.segments;
      const pRad = this.player.radius;
      const pCheckR = lookDist + pRad + 85;
      const pCheckR2 = pCheckR * pCheckR;
      const pStep = pSegs.length > 140 ? 3 : 2;
      let added = 0;
      for (let s = 0; s < pSegs.length; s += pStep) {
        const pt = pSegs[s];
        const dx = pt.x - head.x;
        const dy = pt.y - head.y;
        if (dx * dx + dy * dy <= pCheckR2) {
          enemySegs.push({ wormId: this.player.id, x: pt.x, y: pt.y, r: pRad });
          added++;
          if (added >= 28) break;
        }
      }
    }

    let dangerAhead = false;
    let closestThreatSq = Infinity;
    let leftThreats = 0;
    let rightThreats = 0;
    let frontThreats = 0;
    let rearThreats = 0;
    let repulseX = 0;
    let repulseY = 0;

    // Maintain a generous safe comfort halo around other worms (extra respect around player body)
    const baseHalo = (isCautious ? 148 : isAggressive ? 112 : 132) * (bot.boosting ? 1.24 : 1);

    for (let i = 0; i < enemySegs.length; i++) {
      const sr = enemySegs[i];
      const dx = sr.x - head.x;
      const dy = sr.y - head.y;
      const d2 = dx * dx + dy * dy + 1;
      const isPlayerSeg = sr.wormId === playerId;
      const comfortR = bot.radius + sr.r + baseHalo + (isPlayerSeg ? 26 : 0);
      const comfortR2 = comfortR * comfortR;
      const rel = normalizeAngle(Math.atan2(dy, dx) - bot.angle);
      const absRel = Math.abs(rel);

      if (d2 < comfortR2 * 1.4) {
        if (absRel < 0.78) frontThreats++;
        else if (absRel > 2.25) rearThreats++;
        else if (rel > 0) rightThreats++;
        else leftThreats++;
      }

      if (d2 < comfortR2) {
        const dist = Math.sqrt(d2);
        const weight = ((comfortR - dist) / comfortR) * (isPlayerSeg ? 1.35 : 1);
        repulseX -= (dx / dist) * weight;
        repulseY -= (dy / dist) * weight;
        if (absRel < 2.05 || dist < bot.radius + sr.r + 76) {
          dangerAhead = true;
          if (d2 < closestThreatSq) closestThreatSq = d2;
        }
      } else if (absRel < 1.12 && d2 < lookDist * lookDist) {
        // Predictive forward corridor check: detect walls of segments well before turning radius!
        const forwardR = bot.radius + sr.r + 58;
        const proj = dx * Math.cos(bot.angle) + dy * Math.sin(bot.angle);
        if (proj > 0) {
          const perpSq = d2 - proj * proj;
          if (perpSq < forwardR * forwardR) {
            dangerAhead = true;
            if (d2 < closestThreatSq) closestThreatSq = d2;
          }
        }
      }
    }

    // Explicit Player Head Safety Radius: prevents bots from approaching the player's head directly
    const activePlayer =
      this.player && this.player.alive && this.player.id !== bot.id ? this.player : null;
    const pHead = activePlayer ? activePlayer.segments[0] : null;
    const pSpeed = activePlayer ? BASE_SPEED * (activePlayer.boosting ? BOOST_MULT : 1) : 0;
    const pCos = activePlayer ? Math.cos(activePlayer.angle) : 1;
    const pSin = activePlayer ? Math.sin(activePlayer.angle) : 0;
    const playerHeadSafetyR = activePlayer
      ? bot.radius +
        activePlayer.radius +
        (isCautious ? 255 : isAggressive ? 190 : 225) +
        (activePlayer.boosting ? 75 : 0) +
        (bot.boosting ? 45 : 0)
      : 0;
    const playerHeadSafetyR2 = playerHeadSafetyR * playerHeadSafetyR;
    const pPred1X = pHead ? pHead.x + pCos * (pSpeed * 0.28) : 0;
    const pPred1Y = pHead ? pHead.y + pSin * (pSpeed * 0.28) : 0;
    const pPred2X = pHead ? pHead.x + pCos * (pSpeed * 0.58) : 0;
    const pPred2Y = pHead ? pHead.y + pSin * (pSpeed * 0.58) : 0;
    let insidePlayerHeadSafety = false;

    if (pHead) {
      const pdx = head.x - pHead.x;
      const pdy = head.y - pHead.y;
      const pd2 = pdx * pdx + pdy * pdy + 1;
      const outerSafetyR = playerHeadSafetyR * 1.42;
      const outerSafetyR2 = outerSafetyR * outerSafetyR;

      if (pd2 < outerSafetyR2) {
        const pd = Math.sqrt(pd2);
        const dirToPlayerAng = Math.atan2(-pdy, -pdx);
        const headingTowardPlayer = Math.abs(normalizeAngle(dirToPlayerAng - bot.angle));
        const inInnerZone = pd2 < playerHeadSafetyR2;
        const approachingHeadCone = headingTowardPlayer < 1.38;

        // Also check distance to player's velocity-projected nose position
        const fdx = head.x - pPred1X;
        const fdy = head.y - pPred1Y;
        const fd2 = fdx * fdx + fdy * fdy;
        const inProjectedNose = fd2 < playerHeadSafetyR2 * 0.92;

        if (inInnerZone || inProjectedNose || approachingHeadCone) {
          const awayX = pdx / pd;
          const awayY = pdy / pd;
          // Blend radial push with tangential glide so bots arc smoothly around the player's head
          const crossSide = pdx * pSin - pdy * pCos >= 0 ? 1 : -1;
          const tangX = -awayY * crossSide;
          const tangY = awayX * crossSide;
          const urgency = inInnerZone
            ? 2.4 + ((playerHeadSafetyR - pd) / playerHeadSafetyR) * 2.2
            : inProjectedNose
              ? 1.9
              : ((outerSafetyR - pd) / outerSafetyR) * 1.35;
          repulseX += (awayX * 0.78 + tangX * 0.48) * urgency;
          repulseY += (awayY * 0.78 + tangY * 0.48) * urgency;

          if (inInnerZone || inProjectedNose || (headingTowardPlayer < 0.98 && pd < playerHeadSafetyR * 1.28)) {
            dangerAhead = true;
            insidePlayerHeadSafety = true;
            if (pd2 < closestThreatSq) closestThreatSq = pd2;
          }
        }
      }
    }

    // Predict incoming enemy heads at 0.44s ahead + detect head-on rushes
    const headAvoidR = (isCautious ? 330 : 265) + bot.radius * 3.0;
    const headAvoidR2 = headAvoidR * headAvoidR;
    let headOnAttacker: WormEntity | null = null;
    let headOnDistSq = Infinity;

    for (let i = 0; i < this.worms.length; i++) {
      const other = this.worms[i];
      if (!other.alive || other.id === bot.id) continue;
      const oh = other.segments[0];
      const oSpd = BASE_SPEED * (other.boosting ? BOOST_MULT : 1);
      const predX = oh.x + Math.cos(other.angle) * (oSpd * 0.44);
      const predY = oh.y + Math.sin(other.angle) * (oSpd * 0.44);
      const dx = predX - head.x;
      const dy = predY - head.y;
      const d2 = dx * dx + dy * dy + 1;

      if (d2 < headAvoidR2) {
        const relToOther = Math.abs(normalizeAngle(Math.atan2(dy, dx) - bot.angle));
        const otherAimAtMe = Math.abs(
          normalizeAngle(Math.atan2(head.y - oh.y, head.x - oh.x) - other.angle)
        );
        if (relToOther < 1.05 && otherAimAtMe < 0.85 && d2 < headOnDistSq) {
          headOnAttacker = other;
          headOnDistSq = d2;
        }
        if (
          relToOther < 1.45 &&
          (other.isPlayer || isCautious || other.boosting || other.mass >= bot.mass * 0.45)
        ) {
          dangerAhead = true;
          if (d2 < closestThreatSq) closestThreatSq = d2;
        }
      }
    }

    // Detect if player/enemy is trying to coil-trap this bot (segments on 2+ sides!)
    const isBeingCoiled =
      (leftThreats >= 2 && rightThreats >= 2) ||
      (frontThreats >= 2 && (leftThreats >= 2 || rightThreats >= 2)) ||
      leftThreats + rightThreats + frontThreats + rearThreats >= 7;

    if (dangerAhead || isBeingCoiled || insidePlayerHeadSafety) {
      const offsets = this.aiRayOffsets;
      const rayCount = offsets.length;
      const maxClearSq = lookDist * lookDist;
      const rayClears = new Array<number>(rayCount);
      const rayAngles = new Array<number>(rayCount);
      const hasRepulse = repulseX * repulseX + repulseY * repulseY > 0.01;
      const repulseAng = hasRepulse ? Math.atan2(repulseY, repulseX) : bot.angle;

      for (let r = 0; r < rayCount; r++) {
        const off = offsets[r];
        const candAng = normalizeAngle(bot.angle + off);
        rayAngles[r] = candAng;
        const rx = Math.cos(candAng);
        const ry = Math.sin(candAng);

        // Compute wall clearance along ray instead of blindly dropping all rays near corners
        let minClearSq = maxClearSq;
        const wallDistX =
          rx > 0.01
            ? (HALF_WORLD - 130 - head.x) / rx
            : rx < -0.01
              ? (-HALF_WORLD + 130 - head.x) / rx
              : lookDist;
        const wallDistY =
          ry > 0.01
            ? (HALF_WORLD - 130 - head.y) / ry
            : ry < -0.01
              ? (-HALF_WORLD + 130 - head.y) / ry
              : lookDist;
        const wallClear = Math.max(0, Math.min(lookDist, wallDistX, wallDistY));
        if (wallClear * wallClear < minClearSq) {
          minClearSq = wallClear * wallClear;
        }

        // Check dungeon obstacles along ray
        for (let oi = 0; oi < this.obstacles.length; oi++) {
          const obs = this.obstacles[oi];
          const vx = obs.x - head.x;
          const vy = obs.y - head.y;
          const proj = vx * rx + vy * ry;
          if (proj <= 0 || proj > lookDist) continue;
          const perpSq = vx * vx + vy * vy - proj * proj;
          const safeO = obs.radius + bot.radius + 46;
          if (perpSq < safeO * safeO) {
            const dSq = Math.max(0, proj - obs.radius) ** 2;
            if (dSq < minClearSq) minClearSq = dSq;
          }
        }

        // Check ALL filtered enemy segments (including player body!) along this ray
        for (let i = 0; i < enemySegs.length; i++) {
          const sr = enemySegs[i];
          const vx = sr.x - head.x;
          const vy = sr.y - head.y;
          const proj = vx * rx + vy * ry;
          if (proj <= -18) continue;
          const dSq = vx * vx + vy * vy;
          const perpSq = dSq - proj * proj;
          const corridorR = bot.radius + sr.r + (sr.wormId === playerId ? 68 : 54);
          if (perpSq < corridorR * corridorR) {
            const effClear = Math.max(0, Math.sqrt(dSq) - sr.r - bot.radius);
            const effSq = effClear * effClear;
            if (effSq < minClearSq) minClearSq = effSq;
          }
        }

        // Strongly penalize any ray entering the player's current or projected head safety radius
        if (pHead) {
          const checkHeadZone = (hx: number, hy: number, zoneR: number, mult: number) => {
            const vx = hx - head.x;
            const vy = hy - head.y;
            const proj = vx * rx + vy * ry;
            if (proj <= 0 || proj > lookDist + zoneR) return;
            const dSq = vx * vx + vy * vy;
            const perpSq = dSq - proj * proj;
            if (perpSq < zoneR * zoneR) {
              const clearToZone = Math.max(0, Math.sqrt(dSq) - zoneR);
              const capped = clearToZone * clearToZone;
              minClearSq = Math.min(minClearSq * mult, capped);
            }
          };
          checkHeadZone(pHead.x, pHead.y, playerHeadSafetyR * 0.92, 0.14);
          checkHeadZone(pPred1X, pPred1Y, playerHeadSafetyR * 0.85, 0.18);
          checkHeadZone(pPred2X, pPred2Y, playerHeadSafetyR * 0.72, 0.34);
        }

        // Penalize rays pointing directly into a predicted enemy head or crossing right in front of its nose
        if (headOnAttacker) {
          const oh = headOnAttacker.segments[0];
          const oSpd = BASE_SPEED * (headOnAttacker.boosting ? BOOST_MULT : 1);
          const ox = oh.x + Math.cos(headOnAttacker.angle) * (oSpd * 0.32);
          const oy = oh.y + Math.sin(headOnAttacker.angle) * (oSpd * 0.32);
          const vx = ox - head.x;
          const vy = oy - head.y;
          const proj = vx * rx + vy * ry;
          if (proj > 0) {
            const dSq = vx * vx + vy * vy;
            const perpSq = dSq - proj * proj;
            const headPad = bot.radius + headOnAttacker.radius + 95;
            if (perpSq < headPad * headPad) {
              minClearSq *= 0.25;
            }
          }
        }

        rayClears[r] = minClearSq;
      }

      // Second pass: favor WIDE open area corridors (neighboring ray clearance) over tight gaps
      let bestRayAngle = bot.angle;
      let bestClearSq = 0;
      let bestScore = -Infinity;
      const toCenterAng = Math.atan2(-head.y, -head.x);

      for (let r = 0; r < rayCount; r++) {
        const candAng = rayAngles[r];
        const minClearSq = rayClears[r];
        const leftClear = r > 0 ? rayClears[r - 1] : minClearSq * 0.6;
        const rightClear = r < rayCount - 1 ? rayClears[r + 1] : minClearSq * 0.6;
        const areaWidthBonus = (leftClear + rightClear) * 0.22;

        const repulseBonus = hasRepulse
          ? (Math.PI - Math.abs(normalizeAngle(candAng - repulseAng))) *
            (insidePlayerHeadSafety ? 6200 : 3800)
          : 0;
        const centerPull = Math.abs(normalizeAngle(candAng - toCenterAng)) * 1100;
        const turnPenalty =
          Math.abs(offsets[r]) * (isBeingCoiled || insidePlayerHeadSafety ? 750 : 1850);
        const score = minClearSq + areaWidthBonus + repulseBonus - turnPenalty - centerPull * 0.25;

        if (score > bestScore) {
          bestScore = score;
          bestClearSq = minClearSq;
          bestRayAngle = candAng;
        }
      }

      bot.targetAngle = bestRayAngle;

      // CRITICAL FIX: BRAKE while turning away from danger (tight turning radius!)
      // Only boost when ALREADY lined up with a wide-open escape lane!
      const turnNeeded = Math.abs(normalizeAngle(bestRayAngle - bot.angle));
      const openEscape = bestClearSq > (bot.radius + 165) * (bot.radius + 165);
      if (turnNeeded > 0.42 || !openEscape) {
        bot.boosting = false;
        bot.aiBoostTimer = 0;
      } else if (
        (isBeingCoiled ||
          insidePlayerHeadSafety ||
          closestThreatSq < (bot.radius + 125) * (bot.radius + 125)) &&
        bot.mass > 24
      ) {
        bot.aiBoostTimer = Math.max(bot.aiBoostTimer, isBeingCoiled ? 0.28 : 0.16);
        bot.boosting = true;
      }
      return;
    }

    // 4. Pro Tactical Decision Layer (throttled via aiTurnTimer)
    if (bot.aiTurnTimer > 0) return;
    bot.aiTurnTimer = !isNearCamera
      ? 0.42 + Math.random() * 0.3
      : isAggressive
        ? 0.09 + Math.random() * 0.11
        : isCautious
          ? 0.14 + Math.random() * 0.16
          : 0.16 + Math.random() * 0.18;

    // Helper: check whether a world point sits inside the player's current or projected head safety radius
    const isPointInPlayerHeadSafety = (px: number, py: number, padScale = 1): boolean => {
      if (!pHead) return false;
      const r = playerHeadSafetyR * padScale;
      const r2 = r * r;
      const dx0 = px - pHead.x;
      const dy0 = py - pHead.y;
      if (dx0 * dx0 + dy0 * dy0 < r2) return true;
      const dx1 = px - pPred1X;
      const dy1 = py - pPred1Y;
      return dx1 * dx1 + dy1 * dy1 < r2 * 0.85;
    };

    // Helper: verify a target heading won't steer into enemy bodies, obstacles, or player's head safety radius
    const isHeadingSafe = (ang: number, maxDist: number): boolean => {
      const rx = Math.cos(ang);
      const ry = Math.sin(ang);
      const endX = head.x + rx * Math.min(maxDist, 180);
      const endY = head.y + ry * Math.min(maxDist, 180);
      if (Math.abs(endX) > HALF_WORLD - 150 || Math.abs(endY) > HALF_WORLD - 150) return false;

      // Never pick a heading that approaches into the player's head safety zone
      if (pHead) {
        const vx = pHead.x - head.x;
        const vy = pHead.y - head.y;
        const proj = vx * rx + vy * ry;
        if (proj > 0 && proj < maxDist + playerHeadSafetyR) {
          const perpSq = vx * vx + vy * vy - proj * proj;
          const safeR = playerHeadSafetyR * 0.92;
          if (perpSq < safeR * safeR) return false;
        }
        const fvx = pPred1X - head.x;
        const fvy = pPred1Y - head.y;
        const fproj = fvx * rx + fvy * ry;
        if (fproj > 0 && fproj < maxDist + playerHeadSafetyR * 0.85) {
          const fperpSq = fvx * fvx + fvy * fvy - fproj * fproj;
          const fsafeR = playerHeadSafetyR * 0.82;
          if (fperpSq < fsafeR * fsafeR) return false;
        }
      }

      for (let oi = 0; oi < this.obstacles.length; oi++) {
        const obs = this.obstacles[oi];
        const vx = obs.x - head.x;
        const vy = obs.y - head.y;
        const proj = vx * rx + vy * ry;
        if (proj <= 0 || proj > maxDist) continue;
        const perpSq = vx * vx + vy * vy - proj * proj;
        const safeO = obs.radius + bot.radius + 42;
        if (perpSq < safeO * safeO) return false;
      }

      for (let i = 0; i < enemySegs.length; i++) {
        const sr = enemySegs[i];
        const vx = sr.x - head.x;
        const vy = sr.y - head.y;
        const proj = vx * rx + vy * ry;
        if (proj <= 0 || proj > maxDist) continue;
        const perpSq = vx * vx + vy * vy - proj * proj;
        const pad = bot.radius + sr.r + (sr.wormId === playerId ? 74 : 56);
        if (perpSq < pad * pad) return false;
      }
      return true;
    };

    // 4A. High-value Treasure Chest & Potion Hunting (only when outside player's head safety radius & clear!)
    if (isNearCamera) {
      let bestChest: ChestPickup | null = null;
      let bestChestD2 = 340 * 340;
      for (let i = 0; i < this.chests.length; i++) {
        const ch = this.chests[i];
        if (!ch.alive) continue;
        if (isPointInPlayerHeadSafety(ch.x, ch.y, 0.95)) continue;
        const dx = ch.x - head.x;
        const dy = ch.y - head.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestChestD2) {
          bestChestD2 = d2;
          bestChest = ch;
        }
      }
      if (bestChest) {
        const ang = Math.atan2(bestChest.y - head.y, bestChest.x - head.x);
        if (isHeadingSafe(ang, Math.min(260, Math.sqrt(bestChestD2) + 40))) {
          bot.targetAngle = ang;
          if (
            bestChestD2 > 80 * 80 &&
            bot.mass > 32 &&
            Math.abs(normalizeAngle(ang - bot.angle)) < 0.55 &&
            enemySegs.length < 4
          ) {
            bot.aiBoostTimer = 0.26;
          }
          return;
        }
      }

      let bestPotion: PotionPickup | null = null;
      let bestPotionD2 = 300 * 300;
      for (let i = 0; i < this.potions.length; i++) {
        const p = this.potions[i];
        if (!p.alive) continue;
        if (p.type === 'zoom' || p.type === 'radar') continue; // Bots don't need camera/radar
        if (isPointInPlayerHeadSafety(p.x, p.y, 0.95)) continue;
        const dx = p.x - head.x;
        const dy = p.y - head.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestPotionD2) {
          bestPotionD2 = d2;
          bestPotion = p;
        }
      }
      if (bestPotion) {
        const ang = Math.atan2(bestPotion.y - head.y, bestPotion.x - head.x);
        if (isHeadingSafe(ang, Math.min(240, Math.sqrt(bestPotionD2) + 40))) {
          bot.targetAngle = ang;
          if (
            bestPotionD2 < 230 * 230 &&
            bestPotionD2 > 70 * 70 &&
            bot.mass > 36 &&
            enemySegs.length < 4
          ) {
            bot.aiBoostTimer = 0.22;
          }
          return;
        }
      }
    }

    // 4B. Scan food, coins & freshly dropped corpse piles (skip items inside player head safety radius!)
    const searchR = isCautious ? 390 : 460;
    const foods = this.foodGrid.query(head.x, head.y, searchR, this.queryFoods);
    let bestCorpse: FoodItem | null = null;
    let bestCorpseScore = -1;
    let bestCorpseD2 = Infinity;
    let bestFood: FoodItem | null = null;
    let bestFoodScore = -1;
    const foodCap = Math.min(foods.length, this.lowPerfMode ? 36 : 64);

    for (let i = 0; i < foodCap; i++) {
      const f = foods[i];
      if (!f.alive) continue;
      // Avoid diving in front of the player's mouth for food or corpses
      if (isPointInPlayerHeadSafety(f.x, f.y, 0.96)) continue;
      const dx = f.x - head.x;
      const dy = f.y - head.y;
      const d2 = dx * dx + dy * dy;
      const invDist = 1 / (Math.sqrt(d2) + 24);
      if (f.isCorpse) {
        const cs = f.value * 5.2 * invDist;
        if (cs > bestCorpseScore) {
          bestCorpseScore = cs;
          bestCorpse = f;
          bestCorpseD2 = d2;
        }
      }
      const weight = f.isBigCoin ? 11 : f.isCoin ? 6.8 : f.isCorpse ? 4.8 : 1;
      const sc = f.value * weight * invDist;
      if (sc > bestFoodScore) {
        bestFoodScore = sc;
        bestFood = f;
      }
    }

    // Corpse feast frenzy — ONLY rush if the path is genuinely clear of rival bodies & player's head!
    if (bestCorpse && bestCorpseScore > 0.14) {
      const ang = Math.atan2(bestCorpse.y - head.y, bestCorpse.x - head.x);
      if (isHeadingSafe(ang, Math.min(260, Math.sqrt(bestCorpseD2) + 45))) {
        bot.targetAngle = ang;
        if (
          bestCorpseD2 > 85 * 85 &&
          bestCorpseD2 < 360 * 360 &&
          bot.mass > 30 &&
          Math.abs(normalizeAngle(ang - bot.angle)) < 0.48 &&
          enemySegs.length < 4
        ) {
          bot.aiBoostTimer = 0.24 + Math.random() * 0.18;
        }
        return;
      }
    }

    // 4C. Smart Combat Maneuvers: Safe Orbital Coil + Disciplined Parallel Race & Cut-Off
    // Prioritizes open-area navigation over suicidal head-on approaches toward the player
    if (isNearCamera && bot.mass > 36 && (isAggressive || bot.mass > 165 || skill > 0.85)) {
      let bestTarget: WormEntity | null = null;
      let bestPriority = -1;
      const huntRange = 520 + bot.radius * 4.0;
      const huntRange2 = huntRange * huntRange;

      for (let i = 0; i < this.worms.length; i++) {
        const cand = this.worms[i];
        if (!cand.alive || cand.id === bot.id || cand.shieldTime > 0) continue;
        const ch = cand.segments[0];
        const dx = ch.x - head.x;
        const dy = ch.y - head.y;
        const d2 = dx * dx + dy * dy;
        const minEngageDist = cand.isPlayer ? playerHeadSafetyR * 1.15 : 135;
        if (d2 > huntRange2 || d2 < minEngageDist * minEngageDist) continue;

        const dist = Math.sqrt(d2);
        let priority = (huntRange - dist) / huntRange;
        // Favor battling other bots in open space instead of swarming directly toward the player's head
        if (cand.isPlayer) priority *= 0.68;
        if (cand.mass < bot.mass * 0.5 && bot.mass > 150) priority *= 1.45;
        if (cand.mass > bot.mass * 2.5 && isAggressive && enemySegs.length < 5) priority *= 1.08;
        if (cand.boosting) priority *= 1.05;

        if (priority > bestPriority) {
          bestPriority = priority;
          bestTarget = cand;
        }
      }

      if (bestTarget) {
        const th = bestTarget.segments[0];
        const dx = th.x - head.x;
        const dy = th.y - head.y;
        const distToTarget = Math.sqrt(dx * dx + dy * dy);

        // Maneuver 1: Safe Tightening Orbital Coil Trap around smaller prey
        if (
          bot.mass > 155 &&
          bestTarget.mass < bot.mass * 0.45 &&
          distToTarget < 280 &&
          (!bestTarget.isPlayer || distToTarget > playerHeadSafetyR * 1.05)
        ) {
          const toPrey = Math.atan2(dy, dx);
          const orbitDir = (bot.id & 1) === 0 ? 1 : -1;
          const minOrbitR = bestTarget.isPlayer ? playerHeadSafetyR : 120;
          const tightenR = clamp(128 + bestTarget.radius * 2.2, minOrbitR, 260);
          const radialBias = clamp((distToTarget - tightenR) / 86, -0.45, 0.48);
          const orbitAng = normalizeAngle(toPrey + orbitDir * (Math.PI * 0.48 - radialBias));
          if (isHeadingSafe(orbitAng, 185)) {
            bot.targetAngle = orbitAng;
            if (bot.mass > 190 && distToTarget > tightenR + 32) {
              bot.aiBoostTimer = 0.22;
            }
            return;
          }
        }

        // Maneuver 2: Parallel Race & Disciplined Cut-Off (only with wide safe forward lead!)
        const tCos = Math.cos(bestTarget.angle);
        const tSin = Math.sin(bestTarget.angle);
        const relX = head.x - th.x;
        const relY = head.y - th.y;
        const fwd = relX * tCos + relY * tSin;
        const lat = relX * -tSin + relY * tCos;
        const absLat = Math.abs(lat);
        const sideSign = lat >= 0 ? 1 : -1;
        const minSafeLead =
          (bestTarget.isPlayer ? playerHeadSafetyR * 0.85 : 78) +
          bestTarget.radius * 2.4 +
          bot.radius * 1.4;
        const minSafeLat =
          (bestTarget.isPlayer ? 115 : 68) + bestTarget.radius * 1.6 + bot.radius * 1.2;

        if (fwd > minSafeLead && fwd < minSafeLead + 140 && absLat > minSafeLat && absLat < 240) {
          const cutAngle = normalizeAngle(bestTarget.angle - sideSign * 1.08);
          if (isHeadingSafe(cutAngle, 210)) {
            bot.targetAngle = cutAngle;
            if (bot.mass > 38 && Math.abs(normalizeAngle(cutAngle - bot.angle)) < 0.5) {
              bot.aiBoostTimer = 0.24;
            }
            return;
          }
        }

        if (
          fwd > -90 &&
          fwd <= minSafeLead &&
          absLat > minSafeLat &&
          absLat < 260 &&
          bot.mass > 44
        ) {
          // Racing side-by-side: stay parallel at a wide safe lateral offset outside safety radius
          const safeOffset = Math.max(bestTarget.isPlayer ? playerHeadSafetyR * 0.95 : 112, minSafeLat + 40);
          const overtakeX = clamp(
            th.x + tCos * (185 + bestTarget.radius * 2.4) + -tSin * sideSign * safeOffset,
            -HALF_WORLD + 220,
            HALF_WORLD - 220
          );
          const overtakeY = clamp(
            th.y + tSin * (185 + bestTarget.radius * 2.4) + tCos * sideSign * safeOffset,
            -HALF_WORLD + 220,
            HALF_WORLD - 220
          );
          const raceAng = Math.atan2(overtakeY - head.y, overtakeX - head.x);
          if (isHeadingSafe(raceAng, 200)) {
            bot.targetAngle = raceAng;
            if (Math.abs(normalizeAngle(raceAng - bot.angle)) < 0.42) {
              bot.aiBoostTimer = 0.22;
            }
            return;
          }
        }

        // Maneuver 3: Safe wide flanking intercept (never steer directly at player's nose)
        if (!bestTarget.isPlayer || (absLat > minSafeLat && fwd > 0)) {
          const targetSpeed = BASE_SPEED * (bestTarget.boosting ? BOOST_MULT : 1);
          const myBoostSpeed = BASE_SPEED * BOOST_MULT;
          const tti = clamp(distToTarget / myBoostSpeed, 0.36, 0.98);
          const leadDist =
            targetSpeed * tti +
            bestTarget.radius * 3.8 +
            (bestTarget.isPlayer ? playerHeadSafetyR * 0.75 : 85);
          const flankPad = bestTarget.isPlayer ? playerHeadSafetyR * 0.65 : 82;
          const interceptX = clamp(
            th.x + tCos * leadDist + -tSin * sideSign * flankPad,
            -HALF_WORLD + 220,
            HALF_WORLD - 220
          );
          const interceptY = clamp(
            th.y + tSin * leadDist + tCos * sideSign * flankPad,
            -HALF_WORLD + 220,
            HALF_WORLD - 220
          );
          const interceptAngle = Math.atan2(interceptY - head.y, interceptX - head.x);
          if (
            !isPointInPlayerHeadSafety(interceptX, interceptY, 1.0) &&
            isHeadingSafe(interceptAngle, 220)
          ) {
            bot.targetAngle = interceptAngle;
            return;
          }
        }
      }
    }

    // 4D. Open-area food/coin sweep (or smooth curve toward spacious uncontested arena zones)
    if (bestFood) {
      const foodAng = Math.atan2(bestFood.y - head.y, bestFood.x - head.x);
      if (isHeadingSafe(foodAng, 165)) {
        bot.targetAngle = foodAng;
        return;
      }
    }

    const centerBias = Math.atan2(-head.y, -head.x);
    const drift = isCautious ? 0.68 : 1.02;
    const candidateWander = normalizeAngle(
      bot.aiWanderAngle +
        (Math.random() - 0.5) * drift +
        normalizeAngle(centerBias - bot.aiWanderAngle) * 0.16
    );
    if (isHeadingSafe(candidateWander, 175)) {
      bot.aiWanderAngle = candidateWander;
      bot.targetAngle = candidateWander;
    } else {
      // Pick the widest safe heading around the bot if current drift leads toward a body or player head
      let bestAng = bot.angle;
      let foundSafe = false;
      for (let i = 0; i < this.aiRayOffsets.length; i++) {
        const testAng = normalizeAngle(bot.angle + this.aiRayOffsets[i]);
        if (isHeadingSafe(testAng, 200)) {
          bestAng = testAng;
          foundSafe = true;
          break;
        }
      }
      if (!foundSafe && pHead) {
        bestAng = Math.atan2(head.y - pHead.y, head.x - pHead.x);
      }
      bot.aiWanderAngle = bestAng;
      bot.targetAngle = bestAng;
    }
  }

  private render(): void {
    if (this.renderWorker) {
      this.renderToWorker();
      return;
    }
    if (!this.renderBuffer) return;

    const sprites = getSprites();
    const w = this.viewW;
    const h = this.viewH;

    // Compose frame directly onto hardware display canvas
    const ctx = this.renderBuffer.beginFrame('#09162e');

    // Apply decaying camera shake
    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0) {
      const m = this.shakeMag * (this.shakeTime / 0.3);
      sx = (Math.random() - 0.5) * m * 2;
      sy = (Math.random() - 0.5) * m * 2;
    }

    ctx.translate(w / 2 + sx, h / 2 + sy);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // Visible world bounds for strict frustum culling
    const pad = 120;
    const halfVW = (w / 2) / this.camZoom + pad;
    const halfVH = (h / 2) / this.camZoom + pad;
    const minX = this.camX - halfVW;
    const maxX = this.camX + halfVW;
    const minY = this.camY - halfVH;
    const maxY = this.camY + halfVH;

    // 1. Pre-baked offscreen tiled floor blit (falls back to theme solid color on struggling GPUs)
    const fx0 = Math.max(-HALF_WORLD, minX);
    const fy0 = Math.max(-HALF_WORLD, minY);
    const fx1 = Math.min(HALF_WORLD, maxX);
    const fy1 = Math.min(HALF_WORLD, maxY);
    this.renderBuffer.blitFloor(ctx, fx0, fy0, fx1, fy1, this.themeBgColor);

    // 2. Arena boundary danger glow wall (culled completely when camera is inside safe interior!)
    const borderVisible =
      minX <= -HALF_WORLD + 50 ||
      maxX >= HALF_WORLD - 50 ||
      minY <= -HALF_WORLD + 50 ||
      maxY >= HALF_WORLD - 50;
    if (borderVisible) {
      if (!this.lowPerfMode) {
        ctx.strokeStyle = 'rgba(255, 62, 62, 0.35)';
        ctx.lineWidth = 42;
        ctx.strokeRect(-HALF_WORLD, -HALF_WORLD, WORLD_SIZE, WORLD_SIZE);
      }
      ctx.strokeStyle = '#ff3b47';
      ctx.lineWidth = this.lowPerfMode ? 14 : 10;
      ctx.strokeRect(-HALF_WORLD, -HALF_WORLD, WORLD_SIZE, WORLD_SIZE);
    }

    // 3. Dungeon obstacles (rocks & spiked logs)
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      if (obs.x + 110 < minX || obs.x - 110 > maxX || obs.y + 110 < minY || obs.y - 110 > maxY) {
        continue;
      }
      const img = obs.kind === 'rock' ? sprites.rockObstacle : sprites.logObstacle;
      const drawSize = (obs.radius * 2.75) | 0;
      ctx.drawImage(img, (obs.x - drawSize * 0.5) | 0, (obs.y - drawSize * 0.5) | 0, drawSize, drawSize);
    }

    // 4. Food & Gold Coins (single ultra-fast drawImage pass; skip sin() bobbing on low/high-perf mode)
    const foodSprites = sprites.foods[this.foodTheme];
    const foodSpriteCount = foodSprites.length;
    const isLow = this.lowPerfMode || this.highPerfMode;
    const bobTime = this.worldTime * 3.2;
    for (let i = 0; i < this.foods.length; i++) {
      const f = this.foods[i];
      if (!f.alive) continue;
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;

      const bob = isLow ? 1 : Math.sin(bobTime + f.bobPhase) * 0.06 + 1;
      if (f.isCoin) {
        const img = f.isBigCoin ? sprites.bigCoin : sprites.coin;
        const s = ((f.isBigCoin ? 68 : 42) * f.scale * bob) | 0;
        ctx.drawImage(img, (f.x - s * 0.5) | 0, (f.y - s * 0.5) | 0, s, s);
      } else {
        const img = foodSprites[f.spriteIdx % foodSpriteCount];
        const s = (38 * f.scale * bob) | 0;
        ctx.drawImage(img, (f.x - s * 0.5) | 0, (f.y - s * 0.5) | 0, s, s);
      }
    }

    const useBloom = Boolean(this.save.settings.bloomGlow) && !this.highPerfMode;
    const useShadows = Boolean(this.save.settings.dynamicShadows) && !this.highPerfMode;

    // 5. Potions
    for (let i = 0; i < this.potions.length; i++) {
      const p = this.potions[i];
      if (!p.alive) continue;
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      const img = sprites.potions[p.type];
      const bobY = Math.sin(this.worldTime * 3.6 + p.bobPhase) * 5;
      const pulse = 1 + Math.sin(this.worldTime * 4.5 + p.bobPhase) * 0.05;
      const s = 76 * pulse;
      if (useBloom) {
        ctx.save();
        ctx.globalAlpha = 0.26;
        ctx.fillStyle = POTION_INFO[p.type].color;
        ctx.beginPath();
        ctx.arc(p.x, p.y + bobY, s * 0.54, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(img, p.x - s / 2, p.y - s / 2 + bobY, s, s);
    }

    // 6. Treasure chests
    for (let i = 0; i < this.chests.length; i++) {
      const ch = this.chests[i];
      if (!ch.alive) continue;
      if (ch.x < minX || ch.x > maxX || ch.y < minY || ch.y > maxY) continue;
      const pulse = 1 + Math.sin(this.worldTime * 4 + ch.bobPhase) * 0.07;
      const s = 86 * pulse;
      if (useShadows) {
        ctx.fillStyle = 'rgba(0, 8, 24, 0.34)';
        ctx.beginPath();
        ctx.ellipse(ch.x + 4, ch.y + s * 0.28, s * 0.42, s * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (useBloom) {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#ffe14d';
        ctx.beginPath();
        ctx.arc(ch.x, ch.y, s * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(sprites.chest, ch.x - s / 2, ch.y - s / 2, s, s);
    }

    // 6.5. Pre-allocated pooled snake movement trails (disabled in High-Performance Mode!)
    if (!this.highPerfMode) {
      this.trailPool.render(ctx, minX, maxX, minY, maxY);
    }

    // 7. Worms (draw bots first, player on top for crisp visual clarity)
    for (let w = 0; w < this.worms.length; w++) {
      const worm = this.worms[w];
      if (!worm.alive || worm.isPlayer) continue;
      this.drawWorm(ctx, worm, minX, maxX, minY, maxY);
    }
    if (this.player.alive) {
      this.drawWorm(ctx, this.player, minX, maxX, minY, maxY);
      this.drawPlayerDirectionArrow(ctx);
      if (this.player.buffs.radar) {
        this.drawRadarPointers(ctx);
      }
    }

    // 8. Pooled particles (with frustum culling; disabled in High-Performance Mode!)
    if (!this.highPerfMode) {
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        if (p.isCoin) {
          const s = (p.size * 1.9) | 0;
          ctx.drawImage(sprites.coin, (p.x - s * 0.5) | 0, (p.y - s * 0.5) | 0, s, s);
        } else {
          ctx.fillStyle = p.color;
          if (isLow) {
            const r = p.size * (0.4 + alpha * 0.6);
            ctx.fillRect((p.x - r) | 0, (p.y - r) | 0, (r * 2) | 0, (r * 2) | 0);
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    // 9. Floating +5 / +9 popups (fast shadow fillText on low-perf devices instead of slow strokeText)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let lastFontSz = -1;
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      if (pop.x < minX || pop.x > maxX || pop.y < minY || pop.y > maxY) continue;
      const t = pop.life / pop.maxLife;
      ctx.globalAlpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      const sz = Math.round(18 * pop.scale);
      if (sz !== lastFontSz) {
        ctx.font = `900 ${sz}px Nunito, sans-serif`;
        lastFontSz = sz;
      }
      if (isLow) {
        ctx.fillStyle = 'rgba(0, 12, 30, 0.85)';
        ctx.fillText(pop.text, (pop.x + 1.5) | 0, (pop.y + 1.5) | 0);
      } else {
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 12, 30, 0.85)';
        ctx.strokeText(pop.text, pop.x, pop.y);
      }
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x | 0, pop.y | 0);
    }
    ctx.globalAlpha = 1;

    // 10. Optional Ambient Lighting & Vignette overlay for higher-end devices
    if (this.save.settings.ambientLighting && !this.highPerfMode) {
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

    // Present completed offscreen frame to display canvas in a single atomic blit
    this.renderBuffer.present();
  }

  private drawWorm(
    ctx: CanvasRenderingContext2D,
    worm: WormEntity,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): void {
    const segs = worm.segments;
    const len = segs.length;
    if (len === 0) return;
    const r = worm.radius;

    // Fast O(1) worm visibility probe so completely offscreen bots skip all segment loops
    if (!worm.isPlayer) {
      let anyVisible = false;
      const probeStep = len > 16 ? Math.max(4, (len / 8) | 0) : 2;
      const padR = r * 2.5;
      for (let i = 0; i < len; i += probeStep) {
        const pt = segs[i];
        if (pt.x + padR >= minX && pt.x - padR <= maxX && pt.y + padR >= minY && pt.y - padR <= maxY) {
          anyVisible = true;
          break;
        }
      }
      if (!anyVisible) {
        const tail = segs[len - 1];
        if (
          tail.x + padR < minX ||
          tail.x - padR > maxX ||
          tail.y + padR < minY ||
          tail.y - padR > maxY
        ) {
          return;
        }
      }
    }

    const drawD = r * 2.46; // Stamp padding ratio (64 / 26)
    const halfD = drawD * 0.5;
    const stamps = worm.stamps;

    const isShielded = worm.shieldTime > 0;
    if (isShielded) {
      ctx.globalAlpha = 0.62 + Math.sin(this.worldTime * 18) * 0.22;
    }

    const activeBoost = Boolean(worm.buffs.speed) || (worm.boosting && worm.mass > 12);
    const wavePhase = this.worldTime * 14;

    const useShadows = Boolean(this.save.settings.dynamicShadows) && !this.highPerfMode;
    const useBloom = Boolean(this.save.settings.bloomGlow) && !this.highPerfMode;

    // Soft grounded drop shadow underneath worm for 2.5D depth (opt-in)
    if (useShadows) {
      const prevA = ctx.globalAlpha;
      ctx.globalAlpha = isShielded ? 0.14 : 0.25;
      ctx.fillStyle = '#030814';
      const offX = Math.max(4, r * 0.28);
      const offY = Math.max(6, r * 0.42);
      const shStep = len > 36 ? 2 : 1;
      for (let i = len - 1; i >= 0; i -= shStep) {
        const pt = segs[i];
        if (pt.x + r < minX || pt.x - r > maxX || pt.y + r < minY || pt.y - r > maxY) continue;
        ctx.beginPath();
        ctx.arc(pt.x + offX, pt.y + offY, r * 0.96, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = prevA;
    }

    // Subtle luminous aura beneath player worm for upgraded Lv.3+ skins or Ultra Bloom (disabled in High-Perf Mode!)
    const hasSkinAura =
      worm.isPlayer &&
      !this.autoLowPerf &&
      !this.highPerfMode &&
      this.save.customAppearance.auraEnabled !== false &&
      this.getPlayerSkinBonuses().hasAura;
    if (hasSkinAura || (useBloom && (activeBoost || worm.isPlayer))) {
      const auraR = r * (activeBoost && useBloom ? 1.68 : 1.42 + Math.sin(this.worldTime * 5) * 0.08);
      const prevA = ctx.globalAlpha;
      ctx.globalAlpha = isShielded ? 0.14 : activeBoost && useBloom ? 0.26 : 0.2;
      ctx.fillStyle = worm.buffs.speed ? '#45ffd6' : worm.skin.accent || worm.skin.primary || '#ffe838';
      const aStep = useBloom ? 2 : this.lowPerfMode ? 5 : 3;
      for (let i = len - 1; i >= 0; i -= aStep) {
        const pt = segs[i];
        if (pt.x + auraR < minX || pt.x - auraR > maxX || pt.y + auraR < minY || pt.y - auraR > maxY) {
          continue;
        }
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, auraR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = prevA;
    }

    // Seamless LOD stepping: segments overlap >82% at step=1, >64% at step=2!
    // Halving overdraw is the #1 GPU fill-rate win on budget Android phones.
    const resFactor = this.getResolutionFactor();
    const segStep =
      !worm.isPlayer && (resFactor <= 0.65 || this.highPerfMode) && len > 42
        ? 3
        : (this.lowPerfMode || this.highPerfMode) && len > 16
          ? 2
          : len > 64 && this.camZoom < 0.8
            ? 2
            : 1;
    const shimmerStep = this.lowPerfMode ? 8 : 3;

    for (let i = len - 1; i >= 0; i -= segStep) {
      const pt = segs[i];
      if (pt.x + r < minX || pt.x - r > maxX || pt.y + r < minY || pt.y - r > maxY) continue;

      let scale = 1;
      if (i > len - 6) {
        scale = 0.68 + ((len - 1 - i) / 5) * 0.32;
      } else if (i === 0 && worm.chomp > 0) {
        scale = 1 + worm.chomp * 0.08;
      }

      const d = (drawD * scale) | 0;
      const hd = halfD * scale;
      ctx.drawImage(stamps[i & 3], (pt.x - hd) | 0, (pt.y - hd) | 0, d, d);

      // Lightweight shimmer highlight when boosting (skip on autoLowPerf / High-Performance Mode)
      if (activeBoost && !this.autoLowPerf && !this.highPerfMode && i % shimmerStep === 0) {
        const pulse = Math.sin(wavePhase - i * 0.55);
        if (pulse > 0.38) {
          ctx.fillStyle = worm.buffs.speed
            ? 'rgba(120, 255, 220, 0.3)'
            : 'rgba(255, 245, 180, 0.25)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r * scale * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Always ensure head segment 0 is drawn crisply if segStep > 1 missed it
    if (segStep > 1 && (len - 1) % segStep !== 0) {
      const hPt = segs[0];
      if (hPt.x + r >= minX && hPt.x - r <= maxX && hPt.y + r >= minY && hPt.y - r <= maxY) {
        const hScale = worm.chomp > 0 ? 1 + worm.chomp * 0.08 : 1;
        const d = (drawD * hScale) | 0;
        const hd = halfD * hScale;
        ctx.drawImage(stamps[0], (hPt.x - hd) | 0, (hPt.y - hd) | 0, d, d);
      }
    }

    // Draw expressive cartoon head face
    const head = segs[0];
    if (head.x + r * 2 >= minX && head.x - r * 2 <= maxX && head.y + r * 2 >= minY && head.y - r * 2 <= maxY) {
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(worm.angle);
      const lookDiff = clamp(normalizeAngle(worm.targetAngle - worm.angle), -0.8, 0.8);
      drawWormFace(
        ctx,
        r * (1 + worm.chomp * 0.06),
        worm.skin.eyeStyle,
        worm.skin.mouthStyle,
        worm.skin.accent,
        worm.skin.headAccessory,
        lookDiff,
        worm.chomp
      );
      ctx.restore();

      // Player magnet soft suction ring indicator
      if (worm.isPlayer && worm.buffs.magnet) {
        ctx.strokeStyle = 'rgba(255, 110, 140, 0.32)';
        ctx.lineWidth = 3;
        const baseA = this.worldTime * 2.1;
        const mr = r + 170;
        for (let k = 0; k < 4; k++) {
          const sa = baseA + k * (Math.PI / 2);
          ctx.beginPath();
          ctx.arc(head.x, head.y, mr, sa, sa + 0.9);
          ctx.stroke();
        }
      }

      // Emote speech bubble above player head
      if (worm.isPlayer && this.activeEmote !== 'none' && this.emoteTimer > 0) {
        const em = EMOTES.find((e) => e.id === this.activeEmote);
        if (em) {
          ctx.save();
          ctx.translate(head.x, head.y - r - 38);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(-22, -22, 44, 38, 12);
          ctx.fill();
          ctx.font = '24px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(em.emoji, 0, -2);
          ctx.restore();
        }
      }

      // Clean compact bot name tag
      if (!worm.isPlayer && this.save.settings.showOverlay) {
        ctx.font = '700 13px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillText(worm.name, head.x + 1, head.y - r - 11);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillText(worm.name, head.x, head.y - r - 12);
      }
    }

    if (isShielded) ctx.globalAlpha = 1;
  }

  private drawPlayerDirectionArrow(ctx: CanvasRenderingContext2D): void {
    const head = this.player.segments[0];
    const dist = this.player.radius + 32;
    const ax = head.x + Math.cos(this.player.targetAngle) * dist;
    const ay = head.y + Math.sin(this.player.targetAngle) * dist;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(this.player.targetAngle);
    ctx.fillStyle = this.player.boosting ? '#ffe135' : '#f5921d';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -11);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawRadarPointers(ctx: CanvasRenderingContext2D): void {
    const head = this.player.segments[0];
    // Point toward nearest 3 treasure chests
    for (let i = 0; i < Math.min(3, this.chests.length); i++) {
      const ch = this.chests[i];
      if (!ch.alive) continue;
      const dx = ch.x - head.x;
      const dy = ch.y - head.y;
      if (dx * dx + dy * dy < 320 * 320) continue;
      const ang = Math.atan2(dy, dx);
      const px = head.x + Math.cos(ang) * 155;
      const py = head.y + Math.sin(ang) * 155;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffe838';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private renderMinimap(): void {
    const canvas = this.minimapCanvas;
    const ctx = this.minimapCtx;
    if (!canvas || !ctx) return;

    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(6, 16, 40, 0.56)';
    ctx.fillRect(0, 0, size, size);

    const scale = size / WORLD_SIZE;

    // Subtle obstacles
    if (this.obstacles.length > 0) {
      ctx.fillStyle = 'rgba(130, 165, 220, 0.28)';
      for (let i = 0; i < this.obstacles.length; i++) {
        const o = this.obstacles[i];
        ctx.fillRect((o.x + HALF_WORLD) * scale - 1.5, (o.y + HALF_WORLD) * scale - 1.5, 3, 3);
      }
    }

    // Treasure chests on minimap (always visible in Treasure Hunter or with Radar potion)
    if (this.isDungeon || this.player.buffs.radar) {
      ctx.fillStyle = '#ffd633';
      for (let i = 0; i < this.chests.length; i++) {
        const ch = this.chests[i];
        if (!ch.alive) continue;
        ctx.beginPath();
        ctx.arc((ch.x + HALF_WORLD) * scale, (ch.y + HALF_WORLD) * scale, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Enemy worms as crisp white dots (matches screenshots 4, 5, 19, 27!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (!w.alive || w.isPlayer) continue;
      const h = w.segments[0];
      ctx.fillRect((h.x + HALF_WORLD) * scale - 1.2, (h.y + HALF_WORLD) * scale - 1.2, 2.4, 2.4);
    }

    // Player as glowing bright green dot
    if (this.player.alive) {
      const ph = this.player.segments[0];
      const px = (ph.x + HALF_WORLD) * scale;
      const py = (ph.y + HALF_WORLD) * scale;
      ctx.fillStyle = '#2bff3d';
      ctx.beginPath();
      ctx.arc(px, py, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private computeLeaderboard(): { top: LeaderboardEntry[]; rank: number; total: number } {
    const list: Array<{ name: string; score: number; isPlayer: boolean }> = [];
    for (let i = 0; i < this.ambientLeaders.length; i++) {
      list.push({
        name: this.ambientLeaders[i].name,
        score: Math.floor(this.ambientLeaders[i].score),
        isPlayer: false,
      });
    }
    for (let i = 0; i < this.worms.length; i++) {
      const w = this.worms[i];
      if (!w.alive && !w.isPlayer) continue;
      list.push({
        name: w.name,
        score: Math.floor(this.isCoinMode ? w.coins : w.mass),
        isPlayer: w.isPlayer,
      });
    }
    list.sort((a, b) => b.score - a.score);

    const playerIdx = list.findIndex((e) => e.isPlayer);
    const liveDelta = this.worms.length - (this.targetBotCount + 1);
    const total = clamp(this.baseArenaPop + liveDelta, Math.max(24, this.worms.length), 130);
    // Map lower ranks cleanly across the 120-worm arena scale
    const realRank = playerIdx >= 0 ? playerIdx + 1 : list.length;
    const scaledRank =
      realRank <= 9
        ? realRank
        : clamp(Math.round(9 + ((realRank - 9) / Math.max(1, list.length - 9)) * (total - 12)), 10, total);

    const top: LeaderboardEntry[] = list.slice(0, 9).map((e, i) => ({
      rank: i + 1,
      name: e.name,
      score: e.score,
      isPlayer: e.isPlayer,
    }));

    return { top, rank: scaledRank, total };
  }

  private pushHudSnapshot(): void {
    const { top, rank, total } = this.computeLeaderboard();
    const buffs: ActiveBuffHUD[] = [];
    for (const type of POTION_LIST) {
      const b = this.player.buffs[type];
      if (b && b.remaining > 0) {
        buffs.push({ type, remaining: b.remaining, total: b.total });
      }
    }
    const missionHud: MissionHUD | null = this.mission
      ? {
          label: this.mission.label,
          current: this.mission.current,
          target: this.mission.target,
          timeLeft: Math.ceil(this.mission.timeLeft),
          totalTime: this.mission.totalTime,
          rewardCoins: this.mission.rewardCoins,
        }
      : null;

    this.callbacks.onHudUpdate({
      score: Math.floor(this.isCoinMode ? this.player.coins : this.player.mass),
      rank,
      totalInArena: total,
      coins: this.coinsCollected,
      defeated: this.defeatedCount,
      lifetimeSec: Math.floor(this.lifetimeSec),
      timeRemainingSec: this.timeRemainingSec !== null ? Math.ceil(this.timeRemainingSec) : null,
      leaderboard: top,
      buffs,
      mission: missionHud,
      boosting: Boolean(this.player.buffs.speed) || this.player.boosting,
      fps: this.currentFps,
      pingMs: 0,
      killToast: this.killToast ? { id: this.killToast.id, text: this.killToast.text } : null,
      missionToast: this.missionToast ? { id: this.missionToast.id, text: this.missionToast.text } : null,
      emoteActive: this.activeEmote,
      comboCount: this.comboCount,
      comboMult: this.getComboMultiplier(),
      killStreak: this.killStreak,
      slipstreamPct: Math.round(this.slipstreamCharge),
      dashCooldownPct: this.dashCooldownTimer > 0 ? this.dashCooldownTimer / this.DASH_COOLDOWN : 0,
    });
  }

  private handleResize = (): void => {
    if (this.isRotated) {
      // Rotated 90deg CSS landscape stage uses swapped viewport axes
      this.viewW = Math.max(320, Math.floor(window.innerHeight));
      this.viewH = Math.max(240, Math.floor(window.innerWidth));
    } else {
      const rect = this.canvas.parentElement?.getBoundingClientRect();
      this.viewW = Math.max(320, Math.floor(rect?.width || window.innerWidth));
      this.viewH = Math.max(240, Math.floor(rect?.height || window.innerHeight));
    }
    this.syncRendererDimensions();
    this.renderLoop.markDirty();
  };

  /** Packs frustum-culled arena entities into zero-copy transferable buffers for renderWorker.ts. */
  private renderToWorker(): void {
    const worker = this.renderWorker;
    if (!worker || this.workerBusy) return;

    const w = this.viewW;
    const h = this.viewH;
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      const m = this.shakeMag * (this.shakeTime / 0.3);
      shakeX = (Math.random() - 0.5) * m * 2;
      shakeY = (Math.random() - 0.5) * m * 2;
    }

    const pad = 120;
    const halfVW = (w * 0.5) / this.camZoom + pad;
    const halfVH = (h * 0.5) / this.camZoom + pad;
    const minX = this.camX - halfVW;
    const maxX = this.camX + halfVW;
    const minY = this.camY - halfVH;
    const maxY = this.camY + halfVH;
    const isLow = this.lowPerfMode || this.highPerfMode;
    const bobTime = this.worldTime * 3.2;

    // Obstacles
    const obstacles: WorkerObstacleDraw[] = [];
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      if (obs.x + 110 < minX || obs.x - 110 > maxX || obs.y + 110 < minY || obs.y - 110 > maxY) {
        continue;
      }
      obstacles.push({ x: obs.x, y: obs.y, size: obs.radius * 2.75, kind: obs.kind });
    }

    // Foods & coins (stride-4)
    const maxFoodLen = this.foods.length;
    const foodsBuf = new Float32Array(maxFoodLen * 4);
    let foodCount = 0;
    for (let i = 0; i < maxFoodLen; i++) {
      const f = this.foods[i];
      if (!f.alive) continue;
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
      const bob = isLow ? 1 : Math.sin(bobTime + f.bobPhase) * 0.06 + 1;
      const base = foodCount * 4;
      foodsBuf[base] = f.x;
      foodsBuf[base + 1] = f.y;
      if (f.isCoin) {
        foodsBuf[base + 2] = (f.isBigCoin ? 68 : 42) * f.scale * bob;
        foodsBuf[base + 3] = f.isBigCoin ? -2 : -1;
      } else {
        foodsBuf[base + 2] = 38 * f.scale * bob;
        foodsBuf[base + 3] = f.spriteIdx;
      }
      foodCount++;
    }

    // Potions
    const potions: WorkerPotionDraw[] = [];
    for (let i = 0; i < this.potions.length; i++) {
      const p = this.potions[i];
      if (!p.alive) continue;
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      const bobY = isLow ? 0 : Math.sin(this.worldTime * 3.6 + p.bobPhase) * 5;
      const pulse = isLow ? 1 : 1 + Math.sin(this.worldTime * 4.5 + p.bobPhase) * 0.05;
      potions.push({ x: p.x, y: p.y + bobY, size: 76 * pulse, type: p.type });
    }

    // Chests (stride-3)
    const chestsBuf = new Float32Array(this.chests.length * 3);
    let chestCount = 0;
    for (let i = 0; i < this.chests.length; i++) {
      const ch = this.chests[i];
      if (!ch.alive) continue;
      if (ch.x < minX || ch.x > maxX || ch.y < minY || ch.y > maxY) continue;
      const pulse = isLow ? 1 : 1 + Math.sin(this.worldTime * 4 + ch.bobPhase) * 0.07;
      const base = chestCount * 3;
      chestsBuf[base] = ch.x;
      chestsBuf[base + 1] = ch.y;
      chestsBuf[base + 2] = 86 * pulse;
      chestCount++;
    }

    // Trails (skipped in High-Performance Mode)
    const packedTrails = this.highPerfMode
      ? { data: new Float32Array(0), count: 0 }
      : this.trailPool.packVisible(minX, maxX, minY, maxY);

    // Worms (register style once per worm id; bots first, player on top)
    const resFactor = this.workerAdaptiveScale;
    const playerHasAura =
      !this.autoLowPerf &&
      !this.highPerfMode &&
      this.save.customAppearance.auraEnabled !== false &&
      this.getPlayerSkinBonuses().hasAura;

    const visibleWorms: WormEntity[] = [];
    let totalSampledPts = 0;
    for (let wi = 0; wi < this.worms.length; wi++) {
      const worm = this.worms[wi];
      if (!worm.alive || worm.isPlayer) continue;
      const segs = worm.segments;
      const len = segs.length;
      if (len === 0) continue;
      const padR = worm.radius * 2.5;
      let anyVis = false;
      const probeStep = len > 16 ? Math.max(4, (len / 8) | 0) : 2;
      for (let i = 0; i < len; i += probeStep) {
        const pt = segs[i];
        if (pt.x + padR >= minX && pt.x - padR <= maxX && pt.y + padR >= minY && pt.y - padR <= maxY) {
          anyVis = true;
          break;
        }
      }
      if (!anyVis) {
        const tail = segs[len - 1];
        if (tail.x + padR >= minX && tail.x - padR <= maxX && tail.y + padR >= minY && tail.y - padR <= maxY) {
          anyVis = true;
        }
      }
      if (!anyVis) continue;
      visibleWorms.push(worm);
      const step = (resFactor <= 0.65 || this.highPerfMode) && len > 42 ? 3 : isLow && len > 16 ? 2 : 1;
      totalSampledPts += Math.ceil(len / step) + 1;
    }
    if (this.player.alive && this.player.segments.length > 0) {
      visibleWorms.push(this.player);
      const pLen = this.player.segments.length;
      const pStep = isLow && pLen > 16 ? 2 : 1;
      totalSampledPts += Math.ceil(pLen / pStep) + 1;
    }

    const wormPts = new Float32Array(totalSampledPts * 2);
    const wormsDraw: WorkerWormDraw[] = [];
    let ptCursor = 0;
    const playerEmoteEmoji =
      this.emoteTimer > 0 && this.activeEmote !== 'none'
        ? EMOTES.find((e) => e.id === this.activeEmote)?.emoji
        : undefined;

    for (let wi = 0; wi < visibleWorms.length; wi++) {
      const worm = visibleWorms[wi];
      if (!this.registeredWorkerStyles.has(worm.id)) {
        this.registeredWorkerStyles.add(worm.id);
        worker.postMessage({
          type: 'registerStyle',
          style: {
            id: worm.id,
            name: worm.name,
            primary: worm.skin.primary,
            secondary: worm.skin.secondary,
            accent: worm.skin.accent,
            pattern: worm.skin.pattern,
            eyeStyle: worm.skin.eyeStyle,
            mouthStyle: worm.skin.mouthStyle,
            accessory: worm.skin.headAccessory,
            isPlayer: worm.isPlayer,
          },
        } satisfies WorkerInMessage);
      }

      const segs = worm.segments;
      const len = segs.length;
      const segStep =
        !worm.isPlayer && (resFactor <= 0.65 || this.highPerfMode) && len > 42
          ? 3
          : isLow && len > 16
            ? 2
            : len > 64 && this.camZoom < 0.8
              ? 2
              : 1;

      const ptsOffset = ptCursor;
      for (let i = 0; i < len; i += segStep) {
        wormPts[ptCursor * 2] = segs[i].x;
        wormPts[ptCursor * 2 + 1] = segs[i].y;
        ptCursor++;
      }
      const shieldAlpha =
        worm.shieldTime > 0 ? 0.62 + Math.sin(this.worldTime * 18) * 0.22 : 1;

      wormsDraw.push({
        id: worm.id,
        radius: worm.radius,
        angle: worm.angle,
        targetAngle: worm.targetAngle,
        chomp: worm.chomp,
        shieldAlpha,
        activeBoost: Boolean(worm.buffs.speed) || (worm.boosting && worm.mass > 12),
        hasSpeedBuff: Boolean(worm.buffs.speed),
        hasMagnetBuff: Boolean(worm.buffs.magnet),
        hasAura: worm.isPlayer && playerHasAura,
        emoteEmoji: worm.isPlayer ? playerEmoteEmoji : undefined,
        ptsOffset,
        ptsCount: ptCursor - ptsOffset,
        segStep,
        totalLen: len,
      });
    }

    // Optional player forward indicator & radar pointers
    let playerArrow: WorkerFramePayload['playerArrow'];
    let radars: WorkerRadarDraw[] | undefined;
    if (this.player.alive && this.player.segments.length > 0) {
      const head = this.player.segments[0];
      playerArrow = {
        x: head.x,
        y: head.y,
        radius: this.player.radius,
        angle: this.player.targetAngle,
      };
      if (this.player.buffs.radar) {
        radars = [];
        for (let i = 0; i < this.potions.length; i++) {
          const p = this.potions[i];
          if (!p.alive) continue;
          const dx = p.x - head.x;
          const dy = p.y - head.y;
          if (dx * dx + dy * dy < 320 * 320) continue;
          const ang = Math.atan2(dy, dx);
          radars.push({
            x: head.x + Math.cos(ang) * 72,
            y: head.y + Math.sin(ang) * 72,
            angle: ang,
            color: POTION_INFO[p.type].color,
          });
        }
      }
    }

    // Burst particles (skipped in High-Performance Mode)
    let particleCount = 0;
    const particleColors: string[] = [];
    const particlesBuf = this.highPerfMode
      ? new Float32Array(0)
      : new Float32Array(this.particles.length * 5);
    if (!this.highPerfMode) {
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
        const alpha = 1 - p.life / p.maxLife;
        const base = particleCount * 5;
        particlesBuf[base] = p.x;
        particlesBuf[base + 1] = p.y;
        particlesBuf[base + 2] = p.isCoin ? p.size : p.size * (0.4 + alpha * 0.6);
        particlesBuf[base + 3] = alpha;
        particlesBuf[base + 4] = p.isCoin ? 1 : 0;
        particleColors.push(p.color);
        particleCount++;
      }
    }

    // Floating popups
    const popups: WorkerPopupDraw[] = [];
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      if (pop.x < minX || pop.x > maxX || pop.y < minY || pop.y > maxY) continue;
      const t = pop.life / pop.maxLife;
      popups.push({
        x: pop.x,
        y: pop.y,
        text: pop.text,
        color: pop.color,
        size: Math.round(18 * pop.scale),
        alpha: t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8,
      });
    }

    const payload: WorkerFramePayload = {
      type: 'frame',
      worldSize: WORLD_SIZE,
      worldTime: this.worldTime,
      camX: this.camX,
      camY: this.camY,
      camZoom: this.camZoom,
      shakeX,
      shakeY,
      lowPerfMode: this.lowPerfMode,
      highPerfMode: this.highPerfMode,
      bloomGlow: Boolean(this.save.settings.bloomGlow) && !this.highPerfMode,
      dynamicShadows: Boolean(this.save.settings.dynamicShadows) && !this.highPerfMode,
      ambientLighting: Boolean(this.save.settings.ambientLighting) && !this.highPerfMode,
      solidFloor: this.save.settings.quality === 'low' && this.workerAdaptiveScale <= 0.62,
      themeBg: this.themeBgColor,
      foods: foodsBuf,
      foodCount,
      chests: chestsBuf,
      chestCount,
      potions,
      obstacles,
      trails: packedTrails.data,
      trailCount: packedTrails.count,
      trailColors: this.highPerfMode ? [] : this.trailPool.getColors(),
      wormPts,
      worms: wormsDraw,
      playerArrow,
      radars,
      particles: particlesBuf,
      particleColors,
      particleCount,
      popups,
    };

    this.workerBusy = true;
    worker.postMessage(payload, [
      foodsBuf.buffer,
      chestsBuf.buffer,
      packedTrails.data.buffer,
      wormPts.buffer,
      particlesBuf.buffer,
    ]);
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (performance.now() - this.lastTouchInputMs < 700) return;
    if (this.joystickActive || this.joystickAngle !== null) return;
    const pt = this.mapClientToStage(e.clientX, e.clientY);
    this.pointerActive = true;
    this.pointerScreenX = pt.x;
    this.pointerScreenY = pt.y;
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (performance.now() - this.lastTouchInputMs < 700) return;
    if (this.joystickActive) return;
    if (e.button === 0) {
      soundEngine.unlock();
      const pt = this.mapClientToStage(e.clientX, e.clientY);
      this.pointerActive = true;
      this.pointerScreenX = pt.x;
      this.pointerScreenY = pt.y;
      this.pointerBoost = true;
    }
  };

  private handleMouseUp = (): void => {
    this.pointerBoost = false;
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keysHeld.add(e.code);
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.keyBoost = true;
    } else if (e.code === 'Digit1') {
      this.activateQuickPotion('magnet');
    } else if (e.code === 'Digit2') {
      this.activateQuickPotion('speed');
    } else if (e.code === 'Digit3') {
      this.activateQuickPotion('zoom');
    } else if (e.code === 'KeyE') {
      this.triggerEmote();
    } else if (e.code === 'KeyF') {
      this.triggerDash();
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
    this.canvasTouchBoost = false;
    this.followTouchId = null;
    this.doubleTapBoostActive = false;
    this.joystickAngle = null;
    this.joystickX = 0;
    this.joystickY = 0;
    this.joystickActive = false;
  };

  private handleCanvasTouchStart = (e: TouchEvent): void => {
    this.lastTouchInputMs = performance.now();
    const preset = this.save.settings.controlPreset;
    if (preset === 'joystick' || preset === 'floating' || preset === 'tap') return;
    if (e.cancelable) e.preventDefault();
    soundEngine.unlock();
    const now = this.lastTouchInputMs;
    if (this.followTouchId === null && e.changedTouches.length > 0) {
      if (now - this.lastTouchTapMs < 290) {
        this.doubleTapBoostActive = true;
      }
      this.lastTouchTapMs = now;
      const t = e.changedTouches[0];
      this.followTouchId = t.identifier;
      const pt = this.mapClientToStage(t.clientX, t.clientY);
      this.pointerActive = true;
      this.pointerScreenX = pt.x;
      this.pointerScreenY = pt.y;
    }
    if (e.targetTouches.length >= 2) {
      this.canvasTouchBoost = true;
    }
  };

  private handleCanvasTouchMove = (e: TouchEvent): void => {
    const preset = this.save.settings.controlPreset;
    if (preset === 'joystick' || preset === 'floating' || preset === 'tap') return;
    if (e.cancelable) e.preventDefault();
    this.lastTouchInputMs = performance.now();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (this.followTouchId === null || t.identifier === this.followTouchId) {
        this.followTouchId = t.identifier;
        const pt = this.mapClientToStage(t.clientX, t.clientY);
        this.pointerActive = true;
        this.pointerScreenX = pt.x;
        this.pointerScreenY = pt.y;
        break;
      }
    }
  };

  private handleCanvasTouchEnd = (e: TouchEvent): void => {
    const preset = this.save.settings.controlPreset;
    if (preset === 'joystick' || preset === 'floating' || preset === 'tap') return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === this.followTouchId) {
        this.followTouchId = e.targetTouches.length > 0 ? e.targetTouches[0].identifier : null;
        break;
      }
    }
    if (e.targetTouches.length === 0) {
      this.followTouchId = null;
      this.doubleTapBoostActive = false;
      this.canvasTouchBoost = false;
    } else if (e.targetTouches.length < 2) {
      this.canvasTouchBoost = false;
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('touchstart', this.handleCanvasTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.handleCanvasTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.handleCanvasTouchEnd, { passive: true });
    this.canvas.addEventListener('touchcancel', this.handleCanvasTouchEnd, { passive: true });
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('touchstart', this.handleCanvasTouchStart);
    this.canvas.removeEventListener('touchmove', this.handleCanvasTouchMove);
    this.canvas.removeEventListener('touchend', this.handleCanvasTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.handleCanvasTouchEnd);
  }
}
