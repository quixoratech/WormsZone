import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../game/audio';
import { getSkinById, LANGUAGES, tr } from '../game/data';
import { haptics } from '../game/haptics';
import type { ControlPreset, GameSettings, ParticleDensity, PlayerSave, QualityPreset } from '../game/types';
import { CloseOrangeButton, CoinIcon, WormPreviewCanvas } from './Icons';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  save: PlayerSave;
  autoLandscape: boolean;
  isRotated?: boolean;
  onToggleAutoLandscape: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

type SettingsTab = 'options' | 'arena' | 'controls' | 'language';

const SEG_COLORS = [
  '#f02b2b',
  '#f24429',
  '#f56422',
  '#f7851c',
  '#f9a816',
  '#f5c714',
  '#c7d91c',
  '#8be024',
  '#4ce02b',
  '#1ed638',
];

function SegmentedBar({
  label,
  value,
  icon,
  onChange,
}: {
  label: string;
  value: number;
  icon: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-3 w-full max-w-lg">
      <span className="w-20 text-right font-extrabold text-sm sm:text-base text-white wz-text-stroke">
        {label}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.max(0, value - 1))}
        className="wz-btn-blue w-9 h-9 rounded-lg font-black text-xl leading-none shrink-0 cursor-pointer"
      >
        −
      </button>
      <div className="flex-1 h-8 bg-[#1d3461] border-2 border-[#a8caff] rounded-md p-1 flex gap-1">
        {Array.from({ length: 10 }).map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${label} level ${i + 1}`}
            onClick={() => onChange(i + 1)}
            className="flex-1 h-full rounded-[2px] cursor-pointer"
            style={{
              backgroundColor: i < value ? SEG_COLORS[i] : 'rgba(255,255,255,0.08)',
            }}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange(Math.min(10, value + 1))}
        className="wz-btn-blue w-9 h-9 rounded-lg font-black text-xl leading-none shrink-0 cursor-pointer"
      >
        +
      </button>
      <span className="w-7 text-xl text-center" aria-hidden="true">{icon}</span>
    </div>
  );
}

export function SettingsModal({
  save,
  autoLandscape,
  isRotated = false,
  onToggleAutoLandscape,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const s = save.settings;
  const lang = s.language;
  const [tab, setTab] = useState<SettingsTab>('options');
  const [lastChanged, setLastChanged] = useState<string | null>(null);
  const changeTimerRef = useRef<number | null>(null);
  const skin = getSkinById(save.selectedSkinId);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const touchDragRef = useRef<{ startX: number; startY: number; startTop: number; dragging: boolean } | null>(null);

  const notifyChange = (label: string, patch?: Partial<GameSettings>) => {
    if (patch) onUpdateSettings(patch);
    setLastChanged(label);
    if (changeTimerRef.current !== null) window.clearTimeout(changeTimerRef.current);
    changeTimerRef.current = window.setTimeout(() => setLastChanged(null), 2200);
  };

  useEffect(() => {
    return () => {
      if (changeTimerRef.current !== null) window.clearTimeout(changeTimerRef.current);
    };
  }, []);

  // Reset scroll position when switching tabs so Language & other lists always open at the top
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [tab]);

  // Handle rotated 90deg CSS stage touch scrolling on Android WebViews where physical horizontal
  // swipe corresponds to visual vertical scroll inside the rotated container.
  const handleScrollTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isRotated || e.touches.length !== 1 || !scrollRef.current) {
      touchDragRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchDragRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTop: scrollRef.current.scrollTop,
      dragging: false,
    };
  };

  const handleScrollTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isRotated || !touchDragRef.current || e.touches.length !== 1 || !scrollRef.current) {
      return;
    }
    const t = e.touches[0];
    // For rotate(90deg) transformOrigin top-left, visual Y increases as physical clientX decreases
    const visualDeltaY = touchDragRef.current.startX - t.clientX;
    const visualDeltaX = t.clientY - touchDragRef.current.startY;
    if (!touchDragRef.current.dragging && Math.abs(visualDeltaY) > 6 && Math.abs(visualDeltaY) >= Math.abs(visualDeltaX)) {
      touchDragRef.current.dragging = true;
    }
    if (touchDragRef.current.dragging) {
      scrollRef.current.scrollTop = touchDragRef.current.startTop - visualDeltaY;
    }
  };

  const handleScrollTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    touchDragRef.current = null;
  };

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const presets: Array<{ id: ControlPreset; title: string; desc: string }> = [
    { id: 'joystick', title: 'Joystick + Boost', desc: 'Thumb joystick & boost button' },
    { id: 'follow', title: 'Follow Touch', desc: 'Follow finger · double-tap boost' },
    { id: 'floating', title: 'Floating Joystick', desc: 'Touch anywhere left to steer' },
    { id: 'tap', title: 'Direct Tap', desc: 'Tap direction · boost button' },
  ];

  const qualities: Array<{ id: QualityPreset; title: string; note: string }> = [
    { id: 'low', title: 'Ultra Smooth', note: 'Budget phones · max FPS' },
    { id: 'balanced', title: 'Balanced', note: 'Crisp & fast 60fps' },
    { id: 'high', title: 'High Detail', note: 'Sharpness & density' },
    { id: 'ultra', title: 'Ultra HD', note: 'Flagship · full effects' },
  ];

  const applyQualityWithDefaults = (id: QualityPreset, title: string) => {
    soundEngine.playClick();
    if (id === 'ultra') {
      notifyChange(`Quality: ${title}`, {
        quality: 'ultra',
        highPerformanceMode: false,
        fpsCap30: false,
        resolutionScale: 1.5,
        bloomGlow: true,
        dynamicShadows: true,
        ambientLighting: true,
        antiAliasing: true,
        particleDensity: 'ultra',
      });
    } else if (id === 'high') {
      notifyChange(`Quality: ${title}`, {
        quality: 'high',
        highPerformanceMode: false,
        resolutionScale: 1.25,
        bloomGlow: true,
        dynamicShadows: true,
        ambientLighting: false,
        antiAliasing: true,
        particleDensity: 'high',
      });
    } else if (id === 'low') {
      notifyChange(`Quality: ${title}`, {
        quality: 'low',
        resolutionScale: 1,
        bloomGlow: false,
        dynamicShadows: false,
        ambientLighting: false,
        antiAliasing: false,
        particleDensity: 'low',
      });
    } else {
      notifyChange(`Quality: ${title}`, {
        quality: 'balanced',
        resolutionScale: 1,
        bloomGlow: false,
        dynamicShadows: false,
        ambientLighting: false,
        antiAliasing: true,
        particleDensity: 'normal',
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr(lang, 'settings')}
      onTouchStart={stopBubble}
      onTouchMove={stopBubble}
      onTouchEnd={stopBubble}
      onPointerDown={stopBubble}
      onWheel={stopBubble}
      className="absolute inset-0 z-50 flex flex-col bg-[#1b2c82] touch-auto overflow-hidden"
    >
      <div className="wz-header-bg px-3 sm:px-6 pt-2.5 flex flex-col shrink-0">
        <div className="flex items-center justify-between mb-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'settings')}
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-lg pl-7 pr-3 h-8 min-w-[82px] justify-end">
              <CoinIcon size={26} className="absolute -left-2" />
              <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
            </div>
            <CloseOrangeButton onClick={onClose} />
          </div>
        </div>

        <div className="flex items-end gap-1.5 overflow-x-auto wz-scroll">
          {[
            { id: 'options' as const, icon: '⚙️', label: tr(lang, 'options') },
            { id: 'arena' as const, icon: '🗺️', label: tr(lang, 'arena') },
            { id: 'controls' as const, icon: '🎮', label: tr(lang, 'controls') },
            { id: 'language' as const, icon: '🌐', label: tr(lang, 'language') },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 sm:px-5 h-10 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id ? 'wz-tab-active' : 'wz-tab-inactive'
              }`}
            >
              <span aria-hidden="true">{t.icon}</span>
              {tab === t.id && <span>{t.label}</span>}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={scrollRef}
        onTouchStart={handleScrollTouchStart}
        onTouchMove={handleScrollTouchMove}
        onTouchEnd={handleScrollTouchEnd}
        onTouchCancel={handleScrollTouchEnd}
        className="flex-1 min-h-0 h-full bg-[#4677cc] border-t-4 border-[#6da5f7] px-3 pt-3 pb-6 sm:px-6 sm:pt-5 sm:pb-8 overflow-y-auto overflow-x-hidden overscroll-contain wz-scroll"
      >
        <div
          className={`min-h-full w-full flex flex-col items-center py-1 ${
            tab === 'language' ? 'justify-start' : 'justify-start sm:justify-center'
          }`}
        >
        {tab === 'options' && (
          <div className="w-full max-w-4xl flex flex-col lg:flex-row items-center lg:items-start gap-4 sm:gap-5 pb-4">
          <div className="w-full lg:flex-1 flex flex-col items-center gap-4">
            <SegmentedBar
              label={tr(lang, 'music')}
              value={s.musicVolume}
              icon="🎵"
              onChange={(musicVolume) => {
                soundEngine.unlock();
                notifyChange(`Music: ${musicVolume * 10}%`, { musicVolume });
              }}
            />
            <SegmentedBar
              label={tr(lang, 'sounds')}
              value={s.soundVolume}
              icon="🔊"
              onChange={(soundVolume) => {
                soundEngine.unlock();
                soundEngine.setVolumes(s.musicVolume, soundVolume);
                soundEngine.playClick();
                notifyChange(`Sounds: ${soundVolume * 10}%`, { soundVolume });
              }}
            />

            <div className="w-full h-px bg-white/15" />

            {/* Dedicated Performance Section */}
            <section
              aria-label="Performance"
              className="w-full bg-[#244a96]/85 border-2 border-[#7fb3ff]/45 rounded-2xl p-3 sm:p-4 flex flex-col gap-3 shadow-inner"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm sm:text-base font-black text-[#ffe838] wz-text-stroke flex items-center gap-1.5">
                  <span aria-hidden="true">⚡</span>
                  <span>Performance</span>
                </h2>
                <span className="text-[10px] font-extrabold text-[#b8d8ff]">
                  Android Lag Booster
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {qualities.map((q) => {
                  const active = s.quality === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => applyQualityWithDefaults(q.id, q.title)}
                      className={`p-2 rounded-xl text-center cursor-pointer ${
                        active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue opacity-90'
                      }`}
                    >
                      <div className="text-xs font-black">{q.title}</div>
                      <div className="text-[10px] text-white/90 mt-0.5 leading-tight">{q.note}</div>
                    </button>
                  );
                })}
              </div>

              {/* High-Performance Mode Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(s.highPerformanceMode)}
                onClick={() => {
                  soundEngine.playClick();
                  const next = !s.highPerformanceMode;
                  notifyChange(`High-Perf Mode: ${next ? 'ON' : 'OFF'}`, {
                    highPerformanceMode: next,
                  });
                }}
                className="w-full flex items-center justify-between gap-3 bg-[#193673]/90 border border-white/20 rounded-xl px-3 py-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-white leading-tight">
                    High-Performance Mode
                  </div>
                  <div className="text-[10px] font-bold text-[#c6deff] leading-tight mt-0.5">
                    Disables dust trails, boost bloom, auras &amp; extra particles
                  </div>
                </div>
                <span
                  className={`shrink-0 w-12 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                    s.highPerformanceMode ? 'bg-[#35d929]' : 'bg-[#0f224a]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      s.highPerformanceMode ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

              {/* 30 FPS Frame-Skip Cap Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(s.fpsCap30)}
                onClick={() => {
                  soundEngine.playClick();
                  const next = !s.fpsCap30;
                  notifyChange(`Frame Cap: ${next ? '30 FPS' : 'Native 60+'}`, { fpsCap30: next });
                }}
                className="w-full flex items-center justify-between gap-3 bg-[#193673]/90 border border-white/20 rounded-xl px-3 py-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-white leading-tight">
                    30 FPS Frame-Skip Cap
                  </div>
                  <div className="text-[10px] font-bold text-[#c6deff] leading-tight mt-0.5">
                    Cuts CPU load while keeping full-rate touch steering
                  </div>
                </div>
                <span
                  className={`shrink-0 w-12 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                    s.fpsCap30 ? 'bg-[#35d929]' : 'bg-[#0f224a]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      s.fpsCap30 ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>

              {/* OffscreenCanvas WebWorker Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={s.workerRendering !== false}
                onClick={() => {
                  soundEngine.playClick();
                  const next = s.workerRendering === false;
                  notifyChange(`Worker Canvas: ${next ? 'ON' : 'OFF'}`, { workerRendering: next });
                }}
                className="w-full flex items-center justify-between gap-3 bg-[#193673]/90 border border-white/20 rounded-xl px-3 py-2 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-white leading-tight">
                    Offscreen Worker Canvas
                  </div>
                  <div className="text-[10px] font-bold text-[#c6deff] leading-tight mt-0.5">
                    {typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined'
                      ? 'Renders arena in background thread to cut UI stutter'
                      : 'Unsupported on this browser — using fast direct canvas'}
                  </div>
                </div>
                <span
                  className={`shrink-0 w-12 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                    s.workerRendering !== false ? 'bg-[#35d929]' : 'bg-[#0f224a]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      s.workerRendering !== false ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </section>

            <div className="grid grid-cols-2 gap-2 w-full">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onToggleAutoLandscape();
                  notifyChange(`Auto Landscape: ${!autoLandscape ? 'ON' : 'OFF'}`);
                }}
                className="flex items-center justify-between bg-[#2a54a6]/80 border border-white/25 rounded-xl px-3 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer"
              >
                <span>Auto Landscape</span>
                <span className={autoLandscape ? 'text-[#72ff59]' : 'text-white/70'}>
                  {autoLandscape ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  const next = s.vibrationEnabled === false;
                  haptics.setEnabled(next);
                  if (next) haptics.boostStart();
                  notifyChange(`Haptics: ${next ? 'ON' : 'OFF'}`, { vibrationEnabled: next });
                }}
                className="flex items-center justify-between bg-[#2a54a6]/80 border border-white/25 rounded-xl px-3 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer"
              >
                <span>📳 Haptics</span>
                <span className={s.vibrationEnabled !== false ? 'text-[#72ff59]' : 'text-white/70'}>
                  {s.vibrationEnabled !== false ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  const next = !s.showPerfMonitor;
                  notifyChange(`FPS & Ping: ${next ? 'ON' : 'OFF'}`, { showPerfMonitor: next });
                }}
                className="flex items-center justify-between bg-[#2a54a6]/80 border border-white/25 rounded-xl px-3 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer"
              >
                <span>📊 FPS &amp; Ping</span>
                <span className={s.showPerfMonitor ? 'text-[#72ff59]' : 'text-white/70'}>
                  {s.showPerfMonitor ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  const next = !s.showPerfGraph;
                  notifyChange(`CPU Graph: ${next ? 'ON' : 'OFF'}`, { showPerfGraph: next });
                }}
                className="flex items-center justify-between bg-[#2a54a6]/80 border border-white/25 rounded-xl px-3 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer"
              >
                <span>📈 Perf Graph</span>
                <span className={s.showPerfGraph ? 'text-[#45e6ff]' : 'text-white/70'}>
                  {s.showPerfGraph ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Dedicated Advanced Graphics Section (for flagship phones, tablets & desktops) */}
            <section
              aria-label="Advanced Graphics"
              className="w-full bg-[#1e3f87]/90 border-2 border-[#a78bfa]/50 rounded-2xl p-3 sm:p-4 flex flex-col gap-3 shadow-inner"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-black text-[#ffe838] wz-text-stroke flex items-center gap-1.5">
                  <span aria-hidden="true">✨</span>
                  <span>Advanced Graphics</span>
                </h2>
                <button
                  type="button"
                  onClick={() => applyQualityWithDefaults('ultra', 'Ultra HD')}
                  className="px-2 py-0.5 rounded-md bg-[#7c3aed]/70 hover:bg-[#7c3aed] border border-[#ddd6fe]/50 text-[10px] font-black text-white cursor-pointer"
                >
                  Max Ultra
                </button>
              </div>

              {/* Resolution Scale (Hi-DPI) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-black text-white">
                  <span>Resolution Scale (Hi-DPI)</span>
                  <span className="font-mono text-[#7cf3ff] tabular-nums">
                    {(s.resolutionScale ?? 1).toFixed(2).replace(/\.00$/, '.0')}×
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[0.75, 1, 1.25, 1.5, 2].map((rs) => {
                    const active = (s.resolutionScale ?? 1) === rs;
                    return (
                      <button
                        key={rs}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          notifyChange(`Resolution: ${rs}×`, { resolutionScale: rs });
                        }}
                        className={`h-8 rounded-lg text-[11px] font-black cursor-pointer ${
                          active ? 'wz-btn-green ring-1 ring-[#ffe838]' : 'wz-btn-blue opacity-90'
                        }`}
                      >
                        {rs}×
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Particle & Trail Density */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-black text-white">
                  <span>Particle &amp; Trail Density</span>
                  <span className="text-[#ffe838] capitalize">{s.particleDensity || 'normal'}</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['low', 'normal', 'high', 'ultra'] as ParticleDensity[]).map((pd) => {
                    const active = (s.particleDensity || 'normal') === pd;
                    return (
                      <button
                        key={pd}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          notifyChange(`Particles: ${pd.toUpperCase()}`, {
                            particleDensity: pd,
                            ...(pd === 'high' || pd === 'ultra' ? { highPerformanceMode: false } : {}),
                          });
                        }}
                        className={`h-8 rounded-lg text-[11px] font-black capitalize cursor-pointer ${
                          active ? 'wz-btn-green ring-1 ring-[#ffe838]' : 'wz-btn-blue opacity-90'
                        }`}
                      >
                        {pd}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Granular High-End Shader/Canvas Effect Toggles */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(s.bloomGlow)}
                  onClick={() => {
                    soundEngine.playClick();
                    const next = !s.bloomGlow;
                    notifyChange(`Bloom Glow: ${next ? 'ON' : 'OFF'}`, {
                      bloomGlow: next,
                      ...(next ? { highPerformanceMode: false } : {}),
                    });
                  }}
                  className="flex items-center justify-between bg-[#152d63]/90 border border-white/20 rounded-xl px-3 py-2 text-[11px] font-extrabold cursor-pointer"
                >
                  <span>🌟 Bloom Glow</span>
                  <span className={s.bloomGlow && !s.highPerformanceMode ? 'text-[#72ff59]' : 'text-white/60'}>
                    {s.bloomGlow && !s.highPerformanceMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(s.dynamicShadows)}
                  onClick={() => {
                    soundEngine.playClick();
                    const next = !s.dynamicShadows;
                    notifyChange(`Shadows: ${next ? 'ON' : 'OFF'}`, {
                      dynamicShadows: next,
                      ...(next ? { highPerformanceMode: false } : {}),
                    });
                  }}
                  className="flex items-center justify-between bg-[#152d63]/90 border border-white/20 rounded-xl px-3 py-2 text-[11px] font-extrabold cursor-pointer"
                >
                  <span>🌑 2.5D Shadows</span>
                  <span className={s.dynamicShadows && !s.highPerformanceMode ? 'text-[#72ff59]' : 'text-white/60'}>
                    {s.dynamicShadows && !s.highPerformanceMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(s.ambientLighting)}
                  onClick={() => {
                    soundEngine.playClick();
                    const next = !s.ambientLighting;
                    notifyChange(`Lighting: ${next ? 'ON' : 'OFF'}`, {
                      ambientLighting: next,
                      ...(next ? { highPerformanceMode: false } : {}),
                    });
                  }}
                  className="flex items-center justify-between bg-[#152d63]/90 border border-white/20 rounded-xl px-3 py-2 text-[11px] font-extrabold cursor-pointer"
                >
                  <span>🔦 Ambient Light</span>
                  <span className={s.ambientLighting && !s.highPerformanceMode ? 'text-[#72ff59]' : 'text-white/60'}>
                    {s.ambientLighting && !s.highPerformanceMode ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={s.antiAliasing !== false}
                  onClick={() => {
                    soundEngine.playClick();
                    const next = s.antiAliasing === false;
                    notifyChange(`Anti-Aliasing: ${next ? 'ON' : 'OFF'}`, {
                      antiAliasing: next,
                    });
                  }}
                  className="flex items-center justify-between bg-[#152d63]/90 border border-white/20 rounded-xl px-3 py-2 text-[11px] font-extrabold cursor-pointer"
                >
                  <span>💎 Smooth AA</span>
                  <span className={s.antiAliasing !== false ? 'text-[#72ff59]' : 'text-white/60'}>
                    {s.antiAliasing !== false ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>
              {s.highPerformanceMode && (
                <div className="text-[10px] font-bold text-[#ffe838]/90 text-center">
                  High-Performance Mode is active — turn it OFF or toggle any effect above to enable Ultra visuals.
                </div>
              )}
            </section>

            {/* In-App PWA Install & APK Export helper (keeps main lobby unchanged) */}
            <PWAInstallButton />
          </div>

          {/* Live Options & Performance Preview Card */}
          <div className="w-full lg:w-64 shrink-0 rounded-2xl bg-[#10295c] border-2 border-[#0b1b3d] p-3 flex flex-col gap-2.5 shadow-inner">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-black text-[#ffe838] uppercase tracking-wide">
                Live Preview
              </span>
              {lastChanged ? (
                <span className="text-[9px] font-black bg-[#35d929]/25 border border-[#5eff42]/70 text-[#9fffa0] px-1.5 py-0.5 rounded truncate max-w-[140px]">
                  ✓ {lastChanged}
                </span>
              ) : (
                <span className="text-[9px] font-bold text-white/55">Real-time</span>
              )}
            </div>

            {/* Simulated miniature arena reacting to Performance & HUD toggles */}
            <div className="relative h-32 rounded-xl bg-[#134c88] border border-white/20 overflow-hidden flex items-center justify-center">
              {/* Top-right live FPS / CPU preview */}
              <div className="absolute top-1.5 right-1.5 flex flex-col items-end gap-0.5">
                {s.showPerfMonitor && (
                  <div className="bg-[#040a1a]/92 border border-white/25 rounded px-1 py-0.5 font-mono text-[7.5px] font-black text-[#5eff42] leading-none">
                    {s.fpsCap30 ? '30' : '60'} FPS | 0ms
                  </div>
                )}
                {s.showPerfGraph && (
                  <div className="bg-[#030918]/92 border border-[#45e6ff]/50 rounded p-0.5 w-[64px]">
                    <div className="flex justify-between font-mono text-[6px] font-black leading-none mb-0.5">
                      <span className="text-[#5eff42]">{s.fpsCap30 ? '33ms' : '16ms'}</span>
                      <span className="text-[#45e6ff]">
                        {s.highPerformanceMode
                          ? '14%'
                          : s.quality === 'ultra'
                            ? '64%'
                            : s.quality === 'high'
                              ? '48%'
                              : '26%'}
                      </span>
                    </div>
                    <div className="h-3 flex items-end gap-[1px]">
                      {[45, 50, 42, 60, 48, 40, 52, 46, 44, 55, 42, 48].map((h, i) => (
                        <span
                          key={i}
                          className="flex-1 bg-[#5eff42]/75 rounded-t-[1px]"
                          style={{
                            height: `${Math.max(20, Math.round(h * (s.highPerformanceMode ? 0.65 : s.quality === 'ultra' ? 1.2 : 1)))}%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Ambient lighting & vignette preview */}
              {s.ambientLighting && !s.highPerformanceMode && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at center, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0) 55%, rgba(2,8,28,0.68) 100%)',
                  }}
                />
              )}

              {/* Bloom / glow & particle density preview */}
              {!s.highPerformanceMode && (
                <>
                  <div
                    className={`absolute rounded-full pointer-events-none transition-all ${
                      s.bloomGlow ? 'w-36 h-16 blur-lg opacity-70' : 'w-28 h-12 blur-md opacity-35'
                    }`}
                    style={{ background: skin.accent || '#ffe838' }}
                  />
                  <span className="absolute left-7 top-1/2 -translate-y-2 w-2 h-2 rounded-full bg-[#ffe838]/80" />
                  <span className="absolute left-11 top-1/2 translate-y-2 w-1.5 h-1.5 rounded-full bg-[#45e6ff]/80" />
                  <span className="absolute left-4 top-1/2 w-1.5 h-1.5 rounded-full bg-white/60" />
                  {(s.particleDensity === 'high' || s.particleDensity === 'ultra') && (
                    <>
                      <span className="absolute left-14 top-1/2 -translate-y-4 w-2 h-2 rounded-full bg-[#ff70d9]/85" />
                      <span className="absolute right-8 top-1/2 translate-y-3 w-1.5 h-1.5 rounded-full bg-[#72ff59]/85" />
                    </>
                  )}
                  {s.particleDensity === 'ultra' && (
                    <>
                      <span className="absolute left-9 top-1/2 translate-y-5 w-2 h-2 rounded-full bg-[#ffe838]/90" />
                      <span className="absolute right-12 top-1/2 -translate-y-5 w-1.5 h-1.5 rounded-full bg-[#45e6ff]/90" />
                    </>
                  )}
                </>
              )}

              {/* Dynamic 2.5D drop shadow preview */}
              {s.dynamicShadows && !s.highPerformanceMode && (
                <div className="absolute w-32 h-7 rounded-full bg-[#020714]/55 blur-[3px] translate-x-1.5 translate-y-3 pointer-events-none" />
              )}

              <WormPreviewCanvas
                skin={skin}
                custom={save.customAppearance}
                mode="strip"
                width={136}
                height={42}
                className={`relative z-10 ${s.quality === 'low' ? 'opacity-92' : ''}`}
              />

              <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 text-[8px] font-black z-20">
                <span className="bg-black/50 px-1.5 py-0.5 rounded text-white">
                  {s.quality === 'low'
                    ? 'Ultra Smooth'
                    : s.quality === 'ultra'
                      ? 'Ultra HD'
                      : s.quality === 'high'
                        ? 'High Detail'
                        : 'Balanced'}
                </span>
                <span className="bg-black/50 px-1.5 py-0.5 rounded text-[#7cf3ff]">
                  {(s.resolutionScale ?? 1)}× {s.antiAliasing !== false ? 'AA' : ''}
                </span>
              </div>
            </div>

            {/* Audio Level Bars */}
            <div className="grid grid-cols-2 gap-2 text-[9.5px] font-black">
              <div className="bg-black/25 rounded-lg p-1.5 border border-white/10">
                <div className="flex justify-between text-white/85 mb-1">
                  <span>🎵 Music</span>
                  <span className="tabular-nums text-[#ffe838]">{s.musicVolume * 10}%</span>
                </div>
                <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#5eff42] transition-all"
                    style={{ width: `${s.musicVolume * 10}%` }}
                  />
                </div>
              </div>
              <div className="bg-black/25 rounded-lg p-1.5 border border-white/10">
                <div className="flex justify-between text-white/85 mb-1">
                  <span>🔊 SFX</span>
                  <span className="tabular-nums text-[#ffe838]">{s.soundVolume * 10}%</span>
                </div>
                <div className="h-1.5 rounded bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#45e6ff] transition-all"
                    style={{ width: `${s.soundVolume * 10}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Active flags summary */}
            <div className="flex flex-wrap gap-1 text-[8.5px] font-black">
              <span className={`px-1.5 py-0.5 rounded ${s.bloomGlow && !s.highPerformanceMode ? 'bg-[#ffe838]/25 text-[#ffe838]' : 'bg-white/10 text-white/55'}`}>
                Bloom: {s.bloomGlow && !s.highPerformanceMode ? 'ON' : 'OFF'}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${s.dynamicShadows && !s.highPerformanceMode ? 'bg-[#a78bfa]/30 text-[#e9d5ff]' : 'bg-white/10 text-white/55'}`}>
                Shadow: {s.dynamicShadows && !s.highPerformanceMode ? 'ON' : 'OFF'}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${s.ambientLighting && !s.highPerformanceMode ? 'bg-[#45e6ff]/25 text-[#7cf3ff]' : 'bg-white/10 text-white/55'}`}>
                Light: {s.ambientLighting && !s.highPerformanceMode ? 'ON' : 'OFF'}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${s.fpsCap30 ? 'bg-[#ffe838]/20 text-[#ffe838]' : 'bg-white/10 text-white/75'}`}>
                Cap: {s.fpsCap30 ? '30 FPS' : 'Native'}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${s.vibrationEnabled !== false ? 'bg-[#45e6ff]/20 text-[#7cf3ff]' : 'bg-white/10 text-white/55'}`}>
                📳 {s.vibrationEnabled !== false ? 'ON' : 'OFF'}
              </span>
              <span className={`px-1.5 py-0.5 rounded ${autoLandscape ? 'bg-[#45e6ff]/20 text-[#7cf3ff]' : 'bg-white/10 text-white/55'}`}>
                ↻ {autoLandscape ? 'Auto' : 'Lock'}
              </span>
            </div>
          </div>
          </div>
        )}

        {tab === 'arena' && (
          <div className="w-full max-w-4xl flex flex-col sm:flex-row items-center gap-4 sm:gap-6 pb-4">
            <div className="w-full sm:w-56 md:w-64 flex flex-col items-center gap-3 shrink-0">
              <div className="text-center">
                <div className="text-sm font-extrabold mb-2">Mini-map position</div>
                <div className="flex items-center gap-3 text-sm font-bold">
                  <span className={s.minimapPos === 'left' ? 'text-[#ffe838]' : 'text-white/60'}>Left</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ minimapPos: s.minimapPos === 'left' ? 'right' : 'left' })
                    }
                    className="wz-btn-blue w-10 h-10 rounded-xl font-black cursor-pointer"
                  >
                    ⇄
                  </button>
                  <span className={s.minimapPos === 'right' ? 'text-[#ffe838]' : 'text-white/60'}>Right</span>
                </div>
              </div>

              <div className="text-center">
                <div className="text-sm font-extrabold mb-2">Mini-map size</div>
                <div className="flex items-center gap-2">
                  {([1, 1.2, 1.5] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onUpdateSettings({ minimapSize: sz })}
                      className={`w-12 h-10 rounded-xl text-xs font-black cursor-pointer ${
                        s.minimapSize === sz ? 'wz-btn-green' : 'wz-btn-blue'
                      }`}
                    >
                      x{sz}
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-full space-y-2 text-xs sm:text-sm font-extrabold">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onUpdateSettings({ showInterface: !s.showInterface });
                  }}
                  className="w-full flex items-center justify-between cursor-pointer"
                >
                  <span>Interface</span>
                  <span
                    className={`w-12 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                      s.showInterface ? 'bg-[#35d929]' : 'bg-[#1a3363]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        s.showInterface ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onUpdateSettings({ showOverlay: !s.showOverlay });
                  }}
                  className="w-full flex items-center justify-between cursor-pointer"
                >
                  <span>Overlay</span>
                  <span
                    className={`w-12 h-6 rounded-full p-0.5 flex items-center transition-colors ${
                      s.showOverlay ? 'bg-[#35d929]' : 'bg-[#1a3363]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        s.showOverlay ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>

            {/* Live HUD Mockup Preview showing Minimap, Interface, and Overlay changes */}
            <div className="flex-1 w-full h-56 sm:h-64 rounded-2xl bg-[#134c88] border-2 border-[#10264a] relative p-3 overflow-hidden shadow-inner">
              {s.showInterface ? (
                <>
                  <div
                    className={`absolute top-2.5 ${
                      s.minimapPos === 'left' ? 'right-2.5' : 'left-2.5'
                    } text-[10px] font-bold text-white/90 leading-tight`}
                  >
                    <div>Top players (in the arena: 130)</div>
                    <div>1. HappyOfficer · 9,899,340</div>
                    <div>2. Legi0nerBY · 4,874,223</div>
                    <div className="text-[#ffe838]">10. {save.nickname} · 35,500</div>
                  </div>
                  {s.showOverlay && (
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 bg-[#081533]/85 border border-white/20 rounded-md px-2 py-0.5 text-[8.5px] font-black text-white flex items-center gap-1 whitespace-nowrap">
                      <span>🧰</span>
                      <span>Eat 30 · 14/30</span>
                    </div>
                  )}
                  <div
                    className={`absolute top-2.5 ${
                      s.minimapPos === 'left' ? 'left-2.5' : 'right-2.5'
                    } bg-[#06132e]/65 border border-white/25 rounded flex items-center justify-center transition-all`}
                    style={{
                      width: Math.round(52 * s.minimapSize),
                      height: Math.round(52 * s.minimapSize),
                    }}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#35ff42]" />
                  </div>
                </>
              ) : (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 bg-black/50 border border-white/20 rounded px-2 py-0.5 text-[9.5px] font-black text-white/80">
                  Interface Hidden (Clean View)
                </div>
              )}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <WormPreviewCanvas
                  skin={skin}
                  custom={save.customAppearance}
                  mode="strip"
                  width={150}
                  height={48}
                />
              </div>
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[9px] font-black text-white/85">
                <span className="bg-black/40 px-2 py-0.5 rounded">
                  Map: {s.minimapPos.toUpperCase()} · {s.minimapSize}×
                </span>
                <span className="bg-black/40 px-2 py-0.5 rounded">
                  HUD: {s.showInterface ? 'ON' : 'OFF'} · Overlay: {s.showOverlay ? 'ON' : 'OFF'}
                </span>
              </div>
            </div>
          </div>
        )}

        {tab === 'controls' && (
          <div className="w-full max-w-4xl flex flex-col sm:flex-row items-center gap-4 sm:gap-6 pb-4">
            <div className="w-full sm:w-56 md:w-64 flex flex-col items-center gap-3 shrink-0">
              <div className="text-center">
                <div className="text-sm font-extrabold mb-2">Handedness</div>
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <span className={s.handedness === 'left' ? 'text-[#ffe838]' : 'text-white/60'}>
                    Left-handed
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ handedness: s.handedness === 'left' ? 'right' : 'left' })
                    }
                    className="wz-btn-blue w-9 h-9 rounded-lg font-black cursor-pointer"
                  >
                    ⇄
                  </button>
                  <span className={s.handedness === 'right' ? 'text-[#ffe838]' : 'text-white/60'}>
                    Right-handed
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 w-full">
                {presets.map((p) => {
                  const active = s.controlPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onUpdateSettings({ controlPreset: p.id })}
                      className={`p-2.5 rounded-xl text-left border-2 cursor-pointer ${
                        active
                          ? 'bg-[#2c5cb8] border-[#5eff42] ring-2 ring-[#5eff42]'
                          : 'bg-[#2a54a6]/70 border-white/25'
                      }`}
                    >
                      <div className="text-xs font-black text-white">{p.title}</div>
                      <div className="text-[10px] text-white/80 mt-0.5 leading-tight">{p.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Joystick Sensitivity Slider + Live Response Curve */}
              {(() => {
                const sens = Math.max(0.4, Math.min(2.0, s.joystickSensitivity ?? 1.0));
                const label =
                  sens <= 0.7
                    ? 'Precise'
                    : sens <= 1.15
                      ? 'Balanced'
                      : sens <= 1.55
                        ? 'Responsive'
                        : 'Quick-Turn';
                const curvePts: string[] = [];
                for (let i = 0; i <= 14; i++) {
                  const x = i / 14;
                  const y = Math.pow(x, 1 / sens);
                  const px = (3 + x * 38).toFixed(1);
                  const py = (31 - y * 28).toFixed(1);
                  curvePts.push(`${px},${py}`);
                }
                return (
                  <div
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="w-full rounded-xl bg-[#183878]/85 border border-white/25 px-3 py-2.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="wz-joy-sens-slider"
                        className="text-[11px] font-black text-white leading-tight"
                      >
                        Joystick Sensitivity
                      </label>
                      <span className="text-[10px] font-mono font-black text-[#ffe838] tabular-nums whitespace-nowrap">
                        {sens.toFixed(1)}× · {label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 flex flex-col gap-1">
                        <input
                          id="wz-joy-sens-slider"
                          type="range"
                          min={0.4}
                          max={2.0}
                          step={0.1}
                          value={sens}
                          onChange={(e) => {
                            const next = Math.round(parseFloat(e.target.value) * 10) / 10;
                            onUpdateSettings({ joystickSensitivity: next });
                          }}
                          aria-label="Joystick Sensitivity"
                          className="w-full h-2 accent-[#5eff42] cursor-pointer"
                        />
                        <div className="flex items-center justify-between text-[9px] font-bold text-white/65 leading-none">
                          <span>Precise</span>
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onUpdateSettings({ joystickSensitivity: 1.0 });
                            }}
                            className="text-white/80 hover:text-[#ffe838] underline cursor-pointer"
                          >
                            1.0×
                          </button>
                          <span>Quick-Turn</span>
                        </div>
                      </div>

                      <svg
                        width="44"
                        height="34"
                        viewBox="0 0 44 34"
                        aria-hidden="true"
                        className="shrink-0 rounded bg-[#081533] border border-white/20"
                      >
                        <line
                          x1="3"
                          y1="31"
                          x2="41"
                          y2="3"
                          stroke="rgba(255,255,255,0.22)"
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                        <polyline
                          fill="none"
                          stroke="#5eff42"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={curvePts.join(' ')}
                        />
                      </svg>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Interactive Controls Preview showing ALL presets, handedness & sensitivity */}
            <div className="flex-1 w-full h-56 sm:h-64 rounded-2xl bg-[#134c88] border-2 border-[#10264a] relative flex items-center justify-center overflow-hidden shadow-inner">
              <div className="absolute top-2 left-2.5 right-2.5 flex items-center justify-between text-[9px] font-black">
                <span className="bg-black/45 text-[#ffe838] px-2 py-0.5 rounded capitalize">
                  {s.controlPreset} · {s.handedness}-handed
                </span>
                <span className="bg-black/45 text-[#5eff42] px-2 py-0.5 rounded font-mono tabular-nums">
                  Sens {(s.joystickSensitivity ?? 1).toFixed(1)}×
                </span>
              </div>
              <WormPreviewCanvas
                skin={skin}
                custom={save.customAppearance}
                mode="strip"
                width={170}
                height={52}
              />
              {(s.controlPreset === 'joystick' || s.controlPreset === 'floating') && (
                <>
                  <div
                    className={`absolute bottom-9 ${
                      s.handedness === 'left' ? 'right-6' : 'left-6'
                    } w-16 h-16 rounded-full border-2 ${
                      s.controlPreset === 'floating'
                        ? 'border-dashed border-[#45e6ff] bg-[#45e6ff]/10'
                        : 'border-[#ff9d1c] bg-[#ff9d1c]/10'
                    } flex items-center justify-center`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full ${
                        s.controlPreset === 'floating' ? 'bg-[#45e6ff]' : 'bg-[#ff9d1c]'
                      }`}
                    />
                  </div>
                  <div
                    className={`absolute bottom-9 ${
                      s.handedness === 'left' ? 'left-6' : 'right-6'
                    } w-14 h-14 rounded-full border-2 border-[#ff9d1c] bg-[#ff9d1c]/15 flex items-center justify-center text-[#ff9d1c] font-black text-xl`}
                  >
                    ⚡
                  </div>
                </>
              )}
              {s.controlPreset === 'follow' && (
                <div className="absolute bottom-10 right-10 flex items-center gap-1.5 bg-black/35 border border-[#45e6ff]/60 rounded-full px-2.5 py-1 text-[10px] font-black text-[#7cf3ff]">
                  <span>👆</span> Follow finger · 2× tap boost
                </div>
              )}
              {s.controlPreset === 'tap' && (
                <>
                  <div className="absolute top-12 right-16 w-8 h-8 rounded-full border-2 border-[#ffe838] flex items-center justify-center text-xs">
                    🎯
                  </div>
                  <div
                    className={`absolute bottom-9 ${
                      s.handedness === 'left' ? 'left-6' : 'right-6'
                    } w-14 h-14 rounded-full border-2 border-[#ff9d1c] bg-[#ff9d1c]/15 flex items-center justify-center text-[#ff9d1c] font-black text-xl`}
                  >
                    ⚡
                  </div>
                </>
              )}
              <div className="absolute bottom-2 text-[10px] font-extrabold text-white/85 bg-black/35 px-2.5 py-0.5 rounded-md">
                Desktop: Mouse / WASD · Space Boost · F Dash · 1/2/3 Potions
              </div>
            </div>
          </div>
        )}

        {tab === 'language' && (
          <div className="w-full max-w-3xl flex flex-col gap-3 pt-1 pb-8">
            {/* Live Language Preview showing translated UI strings immediately */}
            <div className="w-full rounded-2xl bg-[#10295c] border-2 border-[#7fb3ff]/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-inner">
              <div className="flex flex-col">
                <span className="text-[9.5px] font-black text-[#7cf3ff] uppercase tracking-wide">
                  Live Language Preview · {LANGUAGES.find((l) => l.code === s.language)?.label || s.language}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] font-extrabold text-white">
                  <span className="bg-black/35 px-2 py-0.5 rounded">{tr(lang, 'settings')}</span>
                  <span className="bg-black/35 px-2 py-0.5 rounded">{tr(lang, 'workshop')}</span>
                  <span className="bg-black/35 px-2 py-0.5 rounded">{tr(lang, 'options')}</span>
                  <span className="bg-black/35 px-2 py-0.5 rounded">{tr(lang, 'selected')}</span>
                </div>
              </div>
              <div className="wz-btn-battle px-3.5 py-1.5 rounded-xl text-xs font-black text-white wz-text-stroke shrink-0">
                {tr(lang, 'toBattle')}
              </div>
            </div>

            <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
              {LANGUAGES.map((l) => {
                const active = s.language === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      notifyChange(`Language: ${l.label}`, { language: l.code });
                    }}
                    className={`h-11 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer ${
                      active
                        ? 'bg-[#2c539e] border-2 border-[#5eff42] ring-1 ring-[#5eff42] text-[#ffe838] shadow-inner'
                        : 'wz-btn-blue text-white/90'
                    }`}
                  >
                    {active ? `✓ ${l.label}` : l.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
