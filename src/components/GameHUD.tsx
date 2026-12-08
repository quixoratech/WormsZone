import React, { useEffect, useRef, useState } from 'react';
import { formatClock, formatDuration, GAME_TIPS, POTION_INFO } from '../game/data';
import type { GameModeId, GameSettings, HudSnapshot, SkinAbility } from '../game/types';
import { CoinIcon, KettlebellIcon, PotionBadgeIcon } from './Icons';
import { MobileControls } from './MobileControls';

export type PerfListener = (
  fps: number,
  pingMs: number | null,
  frameTimeMs?: number,
  cpuPct?: number
) => void;
export type PerfSubscribeFn = (listener: PerfListener) => () => void;

const GRAPH_SAMPLES = 28;
const GRAPH_W = 88;
const GRAPH_H = 22;

interface GameHUDProps {
  hud: HudSnapshot;
  mode: GameModeId;
  matchKey?: number;
  activeAbility?: SkinAbility;
  nickname: string;
  settings: GameSettings;
  isRotated: boolean;
  inventory: { magnet: number; speed: number; zoom: number };
  minimapRef: React.RefObject<HTMLCanvasElement | null>;
  subscribePerf?: PerfSubscribeFn | null;
  reconnecting?: boolean;
  reconnectAttempt?: number;
  onTogglePerfGraph?: () => void;
  onTriggerDash?: () => void;
  onUsePotion: (type: 'magnet' | 'speed' | 'zoom') => void;
  onPause: () => void;
  onJoystickVector: (nx: number, ny: number, active: boolean) => void;
  onTouchBoost: (active: boolean) => void;
  onTriggerEmote: () => void;
}

function drawPerfSparkline(
  canvas: HTMLCanvasElement,
  frameHist: Float32Array,
  cpuHist: Uint8Array,
  head: number,
  count: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, GRAPH_W, GRAPH_H);
  ctx.fillStyle = '#030816';
  ctx.fillRect(0, 0, GRAPH_W, GRAPH_H);

  // Reference lines: 16.7ms (60 FPS) and 33.3ms (30 FPS) on a 0..60ms scale
  const maxMs = 60;
  const y60 = Math.round(GRAPH_H - (16.7 / maxMs) * (GRAPH_H - 4)) - 1;
  const y30 = Math.round(GRAPH_H - (33.3 / maxMs) * (GRAPH_H - 4)) - 1;

  ctx.fillStyle = 'rgba(94, 255, 66, 0.22)';
  ctx.fillRect(0, y60, GRAPH_W, 1);
  ctx.fillStyle = 'rgba(255, 232, 56, 0.22)';
  ctx.fillRect(0, y30, GRAPH_W, 1);

  if (count <= 0) return;

  const barStep = GRAPH_W / GRAPH_SAMPLES;
  const barW = Math.max(1.5, barStep - 0.8);
  const startSlot = GRAPH_SAMPLES - count;

  // 1. Frametime vertical bars (green <= 20ms, yellow <= 36ms, red > 36ms)
  for (let i = 0; i < count; i++) {
    const idx = (head - count + i + GRAPH_SAMPLES) % GRAPH_SAMPLES;
    const ms = frameHist[idx];
    const h = Math.max(2, Math.min(GRAPH_H - 2, (ms / maxMs) * (GRAPH_H - 3)));
    const x = (startSlot + i) * barStep;
    ctx.fillStyle =
      ms <= 20
        ? 'rgba(94, 255, 66, 0.72)'
        : ms <= 36
          ? 'rgba(255, 232, 56, 0.78)'
          : 'rgba(255, 92, 108, 0.88)';
    ctx.fillRect(x, GRAPH_H - h, barW, h);
  }

  // 2. CPU busy % line overlay (cyan, shifting warm when >= 80%)
  ctx.beginPath();
  let lastCpu = 0;
  for (let i = 0; i < count; i++) {
    const idx = (head - count + i + GRAPH_SAMPLES) % GRAPH_SAMPLES;
    const cpu = cpuHist[idx];
    lastCpu = cpu;
    const x = (startSlot + i) * barStep + barW * 0.5;
    const y = Math.max(2, Math.min(GRAPH_H - 2, GRAPH_H - (cpu / 100) * (GRAPH_H - 4) - 1));
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = lastCpu >= 82 ? '#ff8a3d' : '#45e6ff';
  ctx.stroke();
}

function PerfMonitorBadge({
  mode,
  fallbackFps,
  fallbackPingMs,
  subscribePerf,
  showBadge,
  showGraph,
  onToggleGraph,
  alignLeft = false,
  compact = true,
}: {
  mode: GameModeId;
  fallbackFps: number;
  fallbackPingMs?: number | null;
  subscribePerf?: PerfSubscribeFn | null;
  showBadge: boolean;
  showGraph: boolean;
  onToggleGraph?: () => void;
  alignLeft?: boolean;
  compact?: boolean;
}) {
  const [perf, setPerf] = useState<{ fps: number; pingMs: number | null }>({
    fps: fallbackFps,
    pingMs: mode === 'online' ? (fallbackPingMs ?? null) : 0,
  });

  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameTextRef = useRef<HTMLSpanElement | null>(null);
  const cpuTextRef = useRef<HTMLSpanElement | null>(null);
  const frameHistRef = useRef<Float32Array>(new Float32Array(GRAPH_SAMPLES));
  const cpuHistRef = useRef<Uint8Array>(new Uint8Array(GRAPH_SAMPLES));
  const lastSampleRef = useRef<{ ms: number; cpu: number }>({ ms: 16.7, cpu: 0 });
  const histHeadRef = useRef(0);
  const histCountRef = useRef(0);
  const showGraphRef = useRef(showGraph);
  showGraphRef.current = showGraph;

  const paintSampleLabels = (ms: number, cpu: number) => {
    if (frameTextRef.current) {
      frameTextRef.current.textContent = `${Math.round(ms)}ms`;
      frameTextRef.current.style.color =
        ms <= 20 ? '#5eff42' : ms <= 36 ? '#ffe838' : '#ff5c6c';
    }
    if (cpuTextRef.current) {
      cpuTextRef.current.textContent = `${Math.round(cpu)}%`;
      cpuTextRef.current.style.color = cpu >= 82 ? '#ff8a3d' : '#45e6ff';
    }
  };

  useEffect(() => {
    if (!subscribePerf) {
      setPerf({
        fps: fallbackFps,
        pingMs: mode === 'online' ? (fallbackPingMs ?? null) : 0,
      });
      return;
    }
    return subscribePerf((fps, pingMs, frameTimeMs, cpuPct) => {
      const nextPing = mode === 'online' ? pingMs : 0;
      const roundedFps = Math.max(1, Math.min(240, Math.round(fps)));
      setPerf((prev) =>
        prev.fps === roundedFps && prev.pingMs === nextPing
          ? prev
          : { fps: roundedFps, pingMs: nextPing }
      );

      if (typeof frameTimeMs === 'number' && typeof cpuPct === 'number') {
        const clampedCpu = Math.min(100, Math.max(0, Math.round(cpuPct)));
        lastSampleRef.current = { ms: frameTimeMs, cpu: clampedCpu };
        const head = histHeadRef.current;
        frameHistRef.current[head] = frameTimeMs;
        cpuHistRef.current[head] = clampedCpu;
        histHeadRef.current = (head + 1) % GRAPH_SAMPLES;
        if (histCountRef.current < GRAPH_SAMPLES) {
          histCountRef.current += 1;
        }

        if (showGraphRef.current) {
          const canvas = graphCanvasRef.current;
          if (canvas) {
            drawPerfSparkline(
              canvas,
              frameHistRef.current,
              cpuHistRef.current,
              histHeadRef.current,
              histCountRef.current
            );
          }
          paintSampleLabels(frameTimeMs, clampedCpu);
        }
      }
    });
  }, [subscribePerf, mode]);

  // Immediately paint existing ring buffer history & labels when toggling the graph ON
  useEffect(() => {
    if (!showGraph) return;
    const canvas = graphCanvasRef.current;
    if (canvas) {
      drawPerfSparkline(
        canvas,
        frameHistRef.current,
        cpuHistRef.current,
        histHeadRef.current,
        histCountRef.current
      );
    }
    paintSampleLabels(lastSampleRef.current.ms, lastSampleRef.current.cpu);
  }, [showGraph]);

  const displayFps = Math.max(1, Math.round(subscribePerf ? perf.fps : fallbackFps));
  const displayPing = mode === 'online' ? (subscribePerf ? perf.pingMs : fallbackPingMs ?? null) : 0;

  const fpsColor =
    displayFps >= 48 ? 'text-[#5eff42]' : displayFps >= 28 ? 'text-[#ffe838]' : 'text-[#ff5c6c]';
  const pingColor =
    displayPing == null
      ? 'text-white/70'
      : displayPing <= 80
        ? 'text-[#5eff42]'
        : displayPing <= 160
          ? 'text-[#ffe838]'
          : 'text-[#ff5c6c]';

  const stopTouch = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div className="relative flex items-center shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleGraph?.();
        }}
        onPointerDown={stopTouch}
        onTouchStart={stopTouch}
        aria-pressed={showGraph}
        title={showGraph ? 'Hide frametime & CPU graph' : 'Show frametime & CPU graph'}
        aria-label={
          showBadge
            ? mode === 'online'
              ? `Performance monitor: ${displayFps} FPS, ${displayPing != null ? `${displayPing}ms` : 'measuring'} ping. Tap to ${showGraph ? 'hide' : 'show'} graph`
              : `Performance monitor: ${displayFps} FPS, offline 0ms ping. Tap to ${showGraph ? 'hide' : 'show'} graph`
            : `${showGraph ? 'Hide' : 'Show'} performance graph`
        }
        className={
          compact
            ? `pointer-events-auto flex items-center justify-center gap-1 rounded px-1.5 h-5 sm:h-6 font-mono text-[8.5px] sm:text-[9.5px] font-black tabular-nums shadow whitespace-nowrap shrink-0 cursor-pointer active:scale-95 border transition-colors ${
                showGraph
                  ? 'bg-[#081a38]/95 border-[#45e6ff]/80'
                  : 'bg-[#040a1a]/90 border-white/25 hover:border-white/45'
              }`
            : `pointer-events-auto flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-black tabular-nums shadow whitespace-nowrap shrink-0 cursor-pointer active:scale-95 border transition-colors ${
                showGraph
                  ? 'bg-[#081a38]/95 border-[#45e6ff]/80'
                  : 'bg-[#040a1a]/92 border-white/30 hover:border-white/50'
              }`
        }
      >
        {showBadge && (
          <>
            <span className={fpsColor}>{displayFps} FPS</span>
            <span className="text-white/35">|</span>
            <span className={pingColor}>
              {mode === 'online' ? (displayPing != null ? `${displayPing}ms` : '--ms') : '0ms'}
            </span>
          </>
        )}
        <svg
          width="9"
          height="9"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={showGraph ? 'text-[#45e6ff]' : 'text-white/65'}
        >
          <path
            d="M1.5 11.5L5 7.5L8 10L11.5 4.5L14.5 6.5"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {showGraph && (
        <div
          className={`absolute top-full mt-0.5 z-30 pointer-events-none bg-[#030918]/92 border border-[#45e6ff]/45 rounded p-1 shadow-lg w-[96px] ${
            alignLeft ? 'left-0' : 'right-0'
          }`}
        >
          <div className="flex items-center justify-between text-[7px] font-mono font-black tabular-nums leading-none mb-0.5">
            <span ref={frameTextRef} className="text-[#5eff42]">17ms</span>
            <span className="text-white/45">CPU</span>
            <span ref={cpuTextRef} className="text-[#45e6ff]">0%</span>
          </div>
          <canvas
            ref={graphCanvasRef}
            width={GRAPH_W}
            height={GRAPH_H}
            className="block rounded-[2px] border border-white/12 w-[88px] h-[22px]"
          />
        </div>
      )}
    </div>
  );
}

export const GameHUD = React.memo(function GameHUD({
  hud,
  mode,
  matchKey = 0,
  activeAbility,
  nickname,
  settings,
  isRotated,
  inventory,
  minimapRef,
  subscribePerf,
  reconnecting = false,
  reconnectAttempt = 0,
  onTogglePerfGraph,
  onTriggerDash,
  onUsePotion,
  onPause,
  onJoystickVector,
  onTouchBoost,
  onTriggerEmote,
}: GameHUDProps) {
  const isCoinMode = mode === 'treasure';
  const showInterface = settings.showInterface;
  const showOverlay = settings.showOverlay;
  // Clamp minimap so it never collides with the boost button on 320-360px tall landscape phones
  const minimapPx = Math.min(112, Math.max(62, Math.round(74 * settings.minimapSize)));
  const minimapOnLeft = settings.minimapPos === 'left';
  const leftHanded = settings.handedness === 'left';

  // Instant multitouch-safe tap helper: Android WebView swallows synthetic `click` events
  // when a second thumb is actively holding/dragging the joystick.
  const lastTapMapRef = useRef<Record<string, number>>({});
  const makeInstantTap = (key: string, fn?: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      if (now - (lastTapMapRef.current[key] ?? 0) < 180) return;
      lastTapMapRef.current[key] = now;
      fn?.();
    },
    onTouchStart: (e: React.TouchEvent) => {
      e.stopPropagation();
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      const now = performance.now();
      if (now - (lastTapMapRef.current[key] ?? 0) < 320) return;
      lastTapMapRef.current[key] = now;
      fn?.();
    },
  });

  // Transient animated opening Game Tip (auto-dismisses after 5.5s, never blocks steering)
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * GAME_TIPS.length));
  const [tipVisible, setTipVisible] = useState(true);

  useEffect(() => {
    setTipIndex(Math.floor(Math.random() * GAME_TIPS.length));
    setTipVisible(true);
    const timer = window.setTimeout(() => setTipVisible(false), 5500);
    return () => window.clearTimeout(timer);
  }, [mode, matchKey]);

  const tip = GAME_TIPS[tipIndex % GAME_TIPS.length];

  const playerInTop9 = hud.leaderboard.some((e) => e.isPlayer);

  const leaderboardBlock = (
    <div className="text-[9.5px] sm:text-[11px] font-bold text-white/95 leading-[1.18] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] min-w-[148px] sm:min-w-[188px] select-none">
      <div className="text-white font-extrabold mb-0.5 whitespace-nowrap">
        Top players (in the arena: {hud.totalInArena})
      </div>
      {hud.leaderboard.map((entry) => (
        <div
          key={`${entry.rank}_${entry.name}`}
          className={`flex items-center justify-between gap-2 ${
            entry.isPlayer ? 'text-[#ffe838] font-black' : 'text-white/92'
          }`}
        >
          <span className="truncate max-w-[98px] sm:max-w-[128px]">
            {entry.rank}. {entry.name}
          </span>
          <span className="flex items-center gap-1 tabular-nums shrink-0">
            {isCoinMode ? <CoinIcon size={10} /> : <KettlebellIcon size={10} />}
            {entry.score.toLocaleString()}
          </span>
        </div>
      ))}
      {!playerInTop9 && (
        <div className="flex items-center justify-between gap-2 text-[#ffe838] font-black mt-0.5">
          <span className="truncate max-w-[98px] sm:max-w-[128px]">
            {hud.rank}. {nickname}
          </span>
          <span className="flex items-center gap-1 tabular-nums shrink-0">
            {isCoinMode ? <CoinIcon size={10} /> : <KettlebellIcon size={10} />}
            {hud.score.toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );

  const minimapCluster = (
    <div className="flex flex-col items-end gap-1 select-none">
      <div className="flex items-center gap-1.5">
        <PerfMonitorBadge
          mode={mode}
          fallbackFps={hud.fps}
          fallbackPingMs={hud.pingMs}
          subscribePerf={subscribePerf}
          showBadge={settings.showPerfMonitor}
          showGraph={Boolean(settings.showPerfGraph)}
          onToggleGraph={onTogglePerfGraph}
          alignLeft={minimapOnLeft}
          compact
        />
        <div className="relative flex items-center justify-end bg-[#07112b]/78 border border-white/15 rounded-md pl-6 pr-2 h-6 sm:h-7 min-w-[70px] sm:min-w-[84px]">
          <CoinIcon size={22} className="absolute -left-2" />
          <span className="text-[11px] sm:text-xs font-black tabular-nums">
            {hud.coins.toLocaleString()}
          </span>
        </div>
        <button
          type="button"
          data-hud-interactive="true"
          {...makeInstantTap('pause', onPause)}
          aria-label="Pause game"
          className="pointer-events-auto touch-none w-7 h-7 sm:w-8 sm:h-8 rounded-md bg-[#07112b]/82 border border-white/25 flex items-center justify-center text-white hover:bg-[#10204d] active:scale-90 cursor-pointer"
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" className="pointer-events-none">
            <rect x="2.5" y="2" width="4" height="12" rx="1" />
            <rect x="9.5" y="2" width="4" height="12" rx="1" />
          </svg>
        </button>
      </div>

      <canvas
        ref={minimapRef}
        width={minimapPx}
        height={minimapPx}
        className="rounded border border-white/18 block bg-black/45"
        style={{ width: minimapPx, height: minimapPx }}
      />

      {hud.timeRemainingSec !== null && (
        <div className="w-full flex items-center justify-center gap-1 bg-[#09122e]/88 border border-[#e07bff] rounded-md px-1.5 py-0.5 text-[10px] sm:text-[11px] font-extrabold tabular-nums">
          <span aria-hidden="true">⏱</span>
          <span>{formatDuration(hud.timeRemainingSec)}</span>
        </div>
      )}

    </div>
  );

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="absolute inset-0 z-20 pointer-events-none touch-none select-none flex flex-col justify-between overflow-hidden"
      style={{
        paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(8px + env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'calc(10px + env(safe-area-inset-left, 0px))',
        paddingRight: 'calc(10px + env(safe-area-inset-right, 0px))',
      }}
    >
      {/* Dynamic Floating / Fixed Virtual Joystick + Multitouch BOOST Button */}
      <MobileControls
        controlPreset={settings.controlPreset}
        leftHanded={leftHanded}
        isRotated={isRotated}
        sensitivity={settings.joystickSensitivity ?? 1}
        onJoystickVector={onJoystickVector}
        onBoostChange={onTouchBoost}
      />

      {/* Top Perimeter Row (z-30 so Pause & Perf buttons stay above floating touch zones) */}
      {showInterface ? (
        <div className="relative z-30 flex items-start justify-between gap-2 pointer-events-none">
          {minimapOnLeft ? minimapCluster : leaderboardBlock}

          {/* Top-center: Non-blocking Reconnecting indicator + Active Buff Rings + Mini-Mission bar */}
          <div className="flex flex-col items-center gap-1 max-w-[46%]">
            {mode === 'online' && reconnecting && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none flex items-center gap-1.5 bg-[#291700]/94 border border-[#ffbe2e] rounded-lg px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black text-[#ffe699] shadow-lg whitespace-nowrap"
              >
                <span className="inline-block w-2 h-2 rounded-full bg-[#ffbe2e] animate-pulse" />
                <span>
                  Reconnecting...{reconnectAttempt > 1 ? ` (${reconnectAttempt})` : ''}
                </span>
              </div>
            )}
            {hud.buffs.length > 0 && (
              <div className="flex items-center gap-1.5">
                {hud.buffs.map((b) => {
                  const pct = Math.max(0, Math.min(1, b.remaining / b.total));
                  const dash = 82;
                  return (
                    <div
                      key={b.type}
                      className="relative w-8 h-8 rounded-full bg-[#091b42]/88 flex items-center justify-center shadow"
                      title={`${POTION_INFO[b.type].name}: ${Math.ceil(b.remaining)}s`}
                    >
                      <svg className="absolute inset-0 -rotate-90" width="32" height="32" viewBox="0 0 32 32">
                        <circle cx="16" cy="16" r="13" stroke="rgba(255,255,255,0.22)" strokeWidth="2.8" fill="none" />
                        <circle
                          cx="16"
                          cy="16"
                          r="13"
                          stroke={b.remaining < 3 ? '#ff9900' : '#35e830'}
                          strokeWidth="2.8"
                          fill="none"
                          strokeDasharray={dash}
                          strokeDashoffset={dash * (1 - pct)}
                          strokeLinecap="round"
                        />
                      </svg>
                      <PotionBadgeIcon type={b.type} size={16} />
                    </div>
                  );
                })}
              </div>
            )}

            {showOverlay && hud.mission && (
              <div className="flex items-center gap-1.5 bg-[#081533]/78 border border-white/15 rounded-lg px-2 py-0.5">
                <span className="text-sm leading-none" aria-hidden="true">🧰</span>
                <div className="flex flex-col min-w-[82px] sm:min-w-[108px]">
                  <span className="text-[9.5px] sm:text-[10.5px] font-extrabold text-white text-center leading-tight whitespace-nowrap">
                    {hud.mission.label}
                  </span>
                  <div className="relative h-2.5 bg-black/55 rounded-sm overflow-hidden mt-0.5 border border-white/15">
                    <div
                      className="h-full bg-[#3de02d]"
                      style={{
                        width: `${Math.min(100, (hud.mission.current / hud.mission.target) * 100)}%`,
                      }}
                    />
                    <span className="absolute inset-0 flex items-center justify-center text-[8px] font-black tabular-nums">
                      {hud.mission.current}/{hud.mission.target}
                    </span>
                  </div>
                </div>
                <div className="w-7 h-7 rounded-full border-2 border-[#3de02d] bg-black/45 flex items-center justify-center text-[8px] font-black tabular-nums shrink-0">
                  {formatClock(hud.mission.timeLeft)}
                </div>
              </div>
            )}
            {tipVisible && (
              <div className="wz-tip-slide mt-0.5 bg-gradient-to-r from-[#0b1f54]/92 via-[#16347d]/92 to-[#0b1f54]/92 border border-[#ffe838]/75 rounded-xl px-3 py-1 flex items-center gap-1.5 shadow-lg text-center">
                <span className="text-xs sm:text-sm leading-none shrink-0" aria-hidden="true">
                  {tip.icon}
                </span>
                <span className="text-[9.5px] sm:text-[11px] font-extrabold text-[#fff8cc] leading-tight">
                  <span className="text-[#ffe838] font-black uppercase mr-1">Tip:</span>
                  {tip.text}
                </span>
              </div>
            )}
          </div>

          {minimapOnLeft ? leaderboardBlock : minimapCluster}
        </div>
      ) : (
        <div className="relative z-30 flex items-start justify-end gap-1.5 pointer-events-none">
          {mode === 'online' && reconnecting && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none flex items-center gap-1.5 bg-[#291700]/94 border border-[#ffbe2e] rounded-md px-2 py-1 text-[10px] font-black text-[#ffe699] shadow whitespace-nowrap"
            >
              <span className="inline-block w-2 h-2 rounded-full bg-[#ffbe2e] animate-pulse" />
              <span>Reconnecting...</span>
            </div>
          )}
          <PerfMonitorBadge
            mode={mode}
            fallbackFps={hud.fps}
            fallbackPingMs={hud.pingMs}
            subscribePerf={subscribePerf}
            showBadge={settings.showPerfMonitor}
            showGraph={Boolean(settings.showPerfGraph)}
            onToggleGraph={onTogglePerfGraph}
            compact={false}
          />
          <button
            type="button"
            data-hud-interactive="true"
            {...makeInstantTap('pause_min', onPause)}
            aria-label="Pause game"
            className="pointer-events-auto touch-none w-8 h-8 rounded-lg bg-[#07112b]/78 border border-white/25 flex items-center justify-center text-white cursor-pointer"
          >
            ⏸
          </button>
        </div>
      )}

      {/* Bottom Perimeter Row: Toasts + Active Skill Chip + Quick-use Power-up Buttons (z-30 for reliable multitouch) */}
      <div className="relative z-30 flex flex-col items-center gap-1 pb-0.5 pointer-events-none">
        {(hud.killToast || hud.missionToast) && (
          <div className="wz-tip-slide bg-[#081736]/90 border border-[#ffe838]/45 rounded-lg px-3 py-0.5 flex items-center gap-1.5 text-[11px] font-extrabold text-white shadow-lg">
            <span aria-hidden="true">{hud.missionToast ? '🎁' : '⚔️'}</span>
            <span>{hud.missionToast ? hud.missionToast.text : hud.killToast?.text}</span>
          </div>
        )}

        {showInterface && mode !== 'online' && (
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {(hud.comboCount ?? 0) >= 6 && (
              <div className="bg-[#1b1200]/90 border border-[#ffe838]/80 rounded-md px-2 py-0.5 text-[9.5px] font-black text-[#ffe838] tabular-nums shadow">
                ⚡ {hud.comboCount} COMBO · ×{(hud.comboMult ?? 1).toFixed(1)}
              </div>
            )}
            {(hud.killStreak ?? 0) >= 2 && (
              <div className="bg-[#2c0910]/90 border border-[#ff6b4a]/85 rounded-md px-2 py-0.5 text-[9.5px] font-black text-[#ffb347] tabular-nums shadow">
                🔥 {hud.killStreak} STREAK
              </div>
            )}
            {(hud.slipstreamPct ?? 0) >= 35 && (
              <div className="bg-[#041d33]/90 border border-[#45e6ff]/80 rounded-md px-2 py-0.5 text-[9.5px] font-black text-[#45e6ff] tabular-nums shadow">
                💨 DRAFT +{Math.round(((hud.slipstreamPct ?? 0) / 100) * 18)}%
              </div>
            )}
            {activeAbility && (
              <div className="bg-[#07163b]/80 border border-[#7cf3ff]/45 rounded-md px-2 py-0.5 text-[9px] font-black text-[#7cf3ff] tracking-wide">
                {activeAbility.icon} {activeAbility.name}
              </div>
            )}
          </div>
        )}

        {showInterface && (
          <div
            data-hud-interactive="true"
            className="flex items-center gap-2 sm:gap-2.5 px-2 py-1 rounded-full pointer-events-auto touch-none"
          >
            {mode !== 'online' && onTriggerDash && (() => {
              const cd = Math.max(0, Math.min(1, hud.dashCooldownPct ?? 0));
              const ready = cd <= 0.01;
              return (
                <button
                  type="button"
                  data-hud-interactive="true"
                  {...makeInstantTap('dash', () => {
                    if (ready) onTriggerDash();
                  })}
                  aria-disabled={!ready}
                  title={ready ? 'Dash Burst (F)' : 'Dash recharging...'}
                  aria-label={ready ? 'Trigger Dash Burst' : 'Dash Burst recharging'}
                  className={`relative touch-none w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center transition-transform cursor-pointer shadow-md overflow-hidden ${
                    ready
                      ? 'bg-gradient-to-b from-[#00c8ff] to-[#005bb5] border-[#b8f4ff] active:scale-90 ring-2 ring-[#45e6ff]/60'
                      : 'bg-[#091c45]/85 border-[#2c4c8a] opacity-80'
                  }`}
                >
                  {!ready && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-[#45e6ff]/25 pointer-events-none"
                      style={{ height: `${Math.round((1 - cd) * 100)}%` }}
                    />
                  )}
                  <span className="relative text-sm leading-none pointer-events-none">💨</span>
                  <span className="relative text-[7.5px] font-black text-white leading-none mt-0.5 tabular-nums pointer-events-none">
                    {ready ? 'DASH' : `${Math.ceil(cd * 6.5)}s`}
                  </span>
                </button>
              );
            })()}
            {(['magnet', 'speed', 'zoom'] as const).map((type, idx) => {
              const count = inventory[type];
              const isActive = hud.buffs.some((b) => b.type === type);
              return (
                <button
                  key={type}
                  type="button"
                  data-hud-interactive="true"
                  {...makeInstantTap(`potion_${type}`, () => onUsePotion(type))}
                  aria-disabled={count <= 0}
                  title={`${POTION_INFO[type].name} (${idx + 1})`}
                  className={`relative touch-none w-11 h-11 rounded-full border-2 flex items-center justify-center transition-transform cursor-pointer shadow-md ${
                    count > 0
                      ? 'bg-gradient-to-b from-[#1748a8] to-[#0b235c] border-[#6db3ff] active:scale-90'
                      : 'bg-[#091c45]/80 border-[#2c4c8a] opacity-65 active:scale-95'
                  } ${isActive ? 'ring-2 ring-[#ffe838]' : ''}`}
                >
                  <span className="pointer-events-none">
                    <PotionBadgeIcon type={type} size={21} />
                  </span>
                  <span className="pointer-events-none absolute -bottom-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-white text-[#0c2352] text-[10px] font-black flex items-center justify-center tabular-nums shadow">
                    {count}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              data-hud-interactive="true"
              {...makeInstantTap('emote', onTriggerEmote)}
              title="Emote (E)"
              aria-label="Trigger emote"
              className="touch-none w-9 h-9 rounded-full bg-[#091c45]/85 border border-[#4a74bd] flex items-center justify-center text-sm active:scale-90 transition-transform cursor-pointer"
            >
              <span className="pointer-events-none">😉</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
