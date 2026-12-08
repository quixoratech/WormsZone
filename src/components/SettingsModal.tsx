import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../game/audio';
import { getSkinById, LANGUAGES, tr } from '../game/data';
import { haptics } from '../game/haptics';
import type { ControlPreset, GameSettings, PlayerSave, QualityPreset } from '../game/types';
import { CloseOrangeButton, CoinIcon, WormPreviewCanvas } from './Icons';

interface SettingsModalProps {
  save: PlayerSave;
  autoLandscape: boolean;
  isRotated?: boolean;
  onToggleAutoLandscape: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

type SettingsTab = 'options' | 'arena' | 'controls' | 'language';
type LegalDoc = 'privacy' | 'terms' | null;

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

const GRAPHICS_PRESETS: Array<{
  id: QualityPreset;
  label: string;
  patch: Partial<GameSettings>;
}> = [
  {
    id: 'low',
    label: 'Low',
    patch: {
      quality: 'low',
      highPerformanceMode: false,
      resolutionScale: 0.85,
      bloomGlow: false,
      dynamicShadows: false,
      ambientLighting: false,
      antiAliasing: false,
      particleDensity: 'low',
    },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    patch: {
      quality: 'balanced',
      highPerformanceMode: false,
      resolutionScale: 1.0,
      bloomGlow: true,
      dynamicShadows: false,
      ambientLighting: false,
      antiAliasing: true,
      particleDensity: 'normal',
    },
  },
  {
    id: 'high',
    label: 'High',
    patch: {
      quality: 'high',
      highPerformanceMode: false,
      resolutionScale: 1.15,
      bloomGlow: true,
      dynamicShadows: true,
      ambientLighting: true,
      antiAliasing: true,
      particleDensity: 'high',
    },
  },
  {
    id: 'ultra',
    label: 'Ultra',
    patch: {
      quality: 'ultra',
      highPerformanceMode: false,
      resolutionScale: 1.35,
      bloomGlow: true,
      dynamicShadows: true,
      ambientLighting: true,
      antiAliasing: true,
      particleDensity: 'ultra',
    },
  },
];

const PREVIEW_LEADERS = [
  { rank: 1, name: 'Ariful Islam', score: '142,840' },
  { rank: 2, name: 'Lucas Silva', score: '118,320' },
  { rank: 3, name: 'Aisha Khan', score: '96,510' },
  { rank: 4, name: 'Min-jun Park', score: '84,190' },
  { rank: 5, name: 'Dmitry Volkov', score: '71,405' },
  { rank: 6, name: 'Rizky Pratama', score: '58,920' },
  { rank: 7, name: 'Sofia Rossi', score: '44,310' },
  { rank: 8, name: 'Tanvir Ahmed', score: '31,780' },
  { rank: 9, name: 'Haruto Sato', score: '19,450' },
  { rank: 10, name: 'Nadia Rahman', score: '12,640' },
];

const PREVIEW_FOODS = [
  { x: 18, y: 24, c: '#ff4d6d', s: 7 },
  { x: 32, y: 66, c: '#ffe838', s: 8 },
  { x: 46, y: 31, c: '#4cff72', s: 7 },
  { x: 54, y: 74, c: '#48cae4', s: 6 },
  { x: 64, y: 42, c: '#ff9f1c', s: 8 },
  { x: 26, y: 48, c: '#c77dff', s: 7 },
  { x: 74, y: 60, c: '#ff5c8a', s: 6 },
  { x: 41, y: 54, c: '#ffd166', s: 7 },
  { x: 60, y: 20, c: '#56cfe1', s: 6 },
  { x: 82, y: 32, c: '#80ed99', s: 7 },
];

const CONTROL_PRESETS: Array<{ id: ControlPreset; title: string; subtitle: string }> = [
  { id: 'joystick', title: 'Joystick', subtitle: 'Fixed stick + boost button' },
  { id: 'floating', title: 'Floating', subtitle: 'Stick spawns under thumb' },
  { id: 'follow', title: 'Follow', subtitle: 'Worm follows your finger' },
  { id: 'tap', title: 'Twin Pad', subtitle: 'Tap side to speed boost' },
];

function SegmentedBar({
  label,
  value,
  icon,
  onChange,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-center gap-2.5 sm:gap-3 w-full max-w-[460px]">
      <span className="w-18 sm:w-20 text-right font-extrabold text-sm sm:text-base text-white wz-text-stroke shrink-0">
        {label}
      </span>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        className="wz-btn-blue w-9 h-9 rounded-lg font-black text-xl leading-none shrink-0 cursor-pointer flex items-center justify-center"
      >
        −
      </button>
      <div className="flex-1 h-8 bg-[#162d61] border-2 border-[#a8caff] rounded-md p-1 flex gap-1 shadow-inner">
        {Array.from({ length: 10 }).map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${label} level ${i + 1}`}
            onClick={() => onChange(i + 1)}
            className="flex-1 h-full rounded-[2px] cursor-pointer transition-transform active:scale-95"
            style={{
              backgroundColor: i < value ? SEG_COLORS[i] : 'rgba(255,255,255,0.08)',
            }}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => onChange(Math.min(10, value + 1))}
        className="wz-btn-blue w-9 h-9 rounded-lg font-black text-xl leading-none shrink-0 cursor-pointer flex items-center justify-center"
      >
        +
      </button>
      <span className="w-7 flex items-center justify-center shrink-0" aria-hidden="true">
        {icon}
      </span>
    </div>
  );
}

function ToggleSwitch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative w-13 h-7 rounded-full border-2 transition-colors cursor-pointer shrink-0 shadow-inner ${
        checked
          ? 'bg-gradient-to-b from-[#23ad36] to-[#34d448] border-[#c8e0ff]'
          : 'bg-[#1a3366] border-[#7aa8e8]'
      }`}
    >
      <span
        className={`absolute top-0.5 w-5 h-5 rounded-full bg-gradient-to-b from-[#7cc9ff] via-[#3490f5] to-[#1a63cc] border border-white/85 shadow transition-all ${
          checked ? 'left-6.5' : 'left-0.5'
        }`}
      />
    </button>
  );
}

function ControlPresetGlyph({ preset }: { preset: ControlPreset }) {
  if (preset === 'joystick') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10">
        <circle cx="23" cy="25" r="14" fill="none" stroke="#ff9f1c" strokeWidth="2.5" strokeDasharray="3 2" />
        <circle cx="27" cy="22" r="6" fill="#ff9f1c" />
        <circle cx="59" cy="25" r="10" fill="#ff9f1c" fillOpacity="0.25" stroke="#ff9f1c" strokeWidth="2.5" />
        <path d="M60 18l-5 8h4l-1 6 6-8h-4l0-6z" fill="#ffe838" />
      </svg>
    );
  }
  if (preset === 'floating') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10">
        <circle cx="24" cy="24" r="11" fill="none" stroke="#ff9f1c" strokeWidth="2.2" />
        <circle cx="24" cy="24" r="4.5" fill="#ff9f1c" />
        <path d="M24 8v4M24 36v4M8 24h4M36 24h4" stroke="#ffe838" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="59" cy="24" r="9.5" fill="#ff9f1c" fillOpacity="0.22" stroke="#ff9f1c" strokeWidth="2.2" />
        <path d="M60 17l-4.5 7.5h3.5l-1 6 5.5-7.5h-3.5l0-6z" fill="#ffe838" />
      </svg>
    );
  }
  if (preset === 'follow') {
    return (
      <svg viewBox="0 0 80 48" className="w-16 h-10">
        <path d="M14 33 Q32 14 52 22" fill="none" stroke="#5cff47" strokeWidth="5" strokeLinecap="round" />
        <circle cx="53" cy="22" r="4" fill="#5cff47" />
        <path d="M58 24 L68 20" stroke="#ffe838" strokeWidth="2.2" strokeDasharray="2.5 2.5" strokeLinecap="round" />
        <circle cx="67" cy="20" r="6" fill="#ff9f1c" fillOpacity="0.3" stroke="#ff9f1c" strokeWidth="2" />
        <circle cx="67" cy="20" r="2.2" fill="#fff" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 48" className="w-16 h-10">
      <rect x="8" y="9" width="29" height="30" rx="6" fill="#ff9f1c" fillOpacity="0.14" stroke="#ff9f1c" strokeWidth="2" />
      <rect x="43" y="9" width="29" height="30" rx="6" fill="#ffe838" fillOpacity="0.14" stroke="#ffe838" strokeWidth="2" />
      <circle cx="22.5" cy="24" r="6" fill="#ff9f1c" />
      <path d="M59 16l-5 8.5h4l-1.2 7 6.2-9h-4l0-6.5z" fill="#ffe838" />
    </svg>
  );
}

export function SettingsModal({
  save,
  isRotated = false,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const s = save.settings;
  const lang = s.language;
  const [tab, setTab] = useState<SettingsTab>('options');
  const [previewPreset, setPreviewPreset] = useState<ControlPreset>(s.controlPreset);
  const [legalDoc, setLegalDoc] = useState<LegalDoc>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const skin = getSkinById(save.selectedSkinId);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const touchDragRef = useRef<{ startX: number; startY: number; startTop: number; dragging: boolean } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 1900);
  };

  useEffect(() => {
    setPreviewPreset(s.controlPreset);
  }, [s.controlPreset]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [tab]);

  // Smooth Android touch scrolling inside a rotated 90deg landscape stage
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isRotated || !scrollRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchDragRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTop: scrollRef.current.scrollTop,
      dragging: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!isRotated || !scrollRef.current || !touchDragRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchDragRef.current.startX;
    const dy = t.clientY - touchDragRef.current.startY;
    if (!touchDragRef.current.dragging && Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.7) {
      touchDragRef.current.dragging = true;
    }
    if (touchDragRef.current.dragging) {
      scrollRef.current.scrollTop = touchDragRef.current.startTop + dx;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    touchDragRef.current = null;
  };

  const copyVersion = () => {
    const text = `v6.33.3, ${lang}`;
    soundEngine.playClick();
    haptics.pickup();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(`Copied: ${text}`),
        () => showToast(text)
      );
    } else {
      showToast(text);
    }
  };

  const mapScalePx = s.minimapSize === 1.5 ? 74 : s.minimapSize === 1.2 ? 62 : 52;
  const isLeftHanded = s.handedness === 'left';

  return (
    <div
      className="wz-modal-pop absolute inset-0 z-50 flex flex-col bg-[#1b2c82] select-none"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Top Header & 4 Exact Reference Tabs (active tab expands label, inactive tabs are icon-only) */}
      <div className="wz-header-bg px-3 sm:px-6 pt-2 flex flex-col shrink-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <h1 className="font-display text-xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'settings')}
          </h1>
          <div className="flex items-center gap-2">
            <div className="flex items-center">
              <div className="relative flex items-center bg-[#0a1438] border border-white/15 rounded-l-lg pl-7 pr-3 h-8 min-w-[78px] justify-end">
                <CoinIcon size={26} className="absolute -left-2" />
                <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
              </div>
              <div className="wz-btn-blue w-8 h-8 rounded-lg flex items-center justify-center text-white text-lg font-black leading-none pointer-events-none">
                +
              </div>
            </div>
            <CloseOrangeButton onClick={onClose} />
          </div>
        </div>

        <div className="flex items-end gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'options', icon: '⚙️', label: tr(lang, 'options') },
              { id: 'arena', icon: '🗺️', label: tr(lang, 'arena') },
              { id: 'controls', icon: '🎮', label: tr(lang, 'controls') },
              { id: 'language', icon: '🌐', label: tr(lang, 'language') },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.label}
                onClick={() => {
                  soundEngine.playClick();
                  haptics.pickup();
                  setTab(t.id);
                }}
                className={`h-9 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-all ${
                  active
                    ? 'wz-tab-active px-5 sm:px-8 min-w-[126px] sm:min-w-[158px]'
                    : 'wz-tab-inactive w-13 sm:w-16'
                }`}
              >
                <span className="text-base sm:text-lg leading-none" aria-hidden="true">
                  {t.icon}
                </span>
                {active && <span>{t.label}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable Content Area (smooth royal sky-blue matching screenshots 193627–193656) */}
      <div
        ref={scrollRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="relative flex-1 bg-gradient-to-b from-[#4c7dd6] via-[#4574cc] to-[#3c69bd] border-t-4 border-[#6ba6ff] p-3 sm:p-5 overflow-y-auto overscroll-contain touch-pan-y wz-scroll"
      >
        {toast && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] px-4 py-1.5 rounded-xl bg-[#091845]/95 border-2 border-[#ffe838] text-xs font-extrabold text-[#ffe838] shadow-lg pointer-events-none">
            {toast}
          </div>
        )}

        {/* TAB 1: OPTIONS (Matches screenshot 193627 + single compact Graphics row) */}
        {tab === 'options' && (
          <div className="min-h-full max-w-xl mx-auto flex flex-col items-center justify-center gap-3.5 py-1">
            <SegmentedBar
              label="Music"
              value={s.musicVolume}
              icon={<span className="text-xl">🎵</span>}
              onChange={(musicVolume) => {
                soundEngine.playClick();
                onUpdateSettings({ musicVolume });
              }}
            />

            <SegmentedBar
              label="Sounds"
              value={s.soundVolume}
              icon={<span className="text-xl">🔊</span>}
              onChange={(soundVolume) => {
                onUpdateSettings({ soundVolume });
                if (soundVolume > 0) soundEngine.playClick();
              }}
            />

            {/* Single compact Graphics quality row (strictly persisted, never auto-downgraded) */}
            <div className="flex items-center justify-center gap-2.5 sm:gap-3 w-full max-w-[460px]">
              <span className="w-18 sm:w-20 text-right font-extrabold text-sm sm:text-base text-white wz-text-stroke shrink-0">
                Graphics
              </span>
              <div className="flex-1 grid grid-cols-4 gap-1.5 bg-[#162d61] border-2 border-[#a8caff] rounded-lg p-1">
                {GRAPHICS_PRESETS.map((preset) => {
                  const active = s.quality === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        haptics.pickup();
                        onUpdateSettings(preset.patch);
                        showToast(`Graphics locked: ${preset.label}`);
                      }}
                      className={`h-7 rounded-md text-[11px] sm:text-xs font-black cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#29c93c] text-white border border-[#b7ffbe] shadow'
                          : 'bg-[#214084] text-white/85 hover:bg-[#2c52a3]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <span className="w-7 text-xl text-center shrink-0" aria-hidden="true">
                ✨
              </span>
            </div>

            {/* Social section */}
            <div className="flex flex-col items-center gap-2 mt-1">
              <p className="text-xs sm:text-sm font-extrabold text-[#ffe838] wz-text-stroke text-center">
                Don&apos;t miss special events and gifts!
              </p>
              <div className="flex items-center justify-center gap-3">
                {[
                  {
                    id: 'Facebook',
                    bg: 'from-[#2f7cf6] to-[#1852bd]',
                    svg: (
                      <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white">
                        <path d="M13.5 21v-7.6h2.6l.4-3h-3V8.5c0-.9.3-1.5 1.5-1.5h1.6V4.3c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.1H7.6v3h2.6V21h3.3z" />
                      </svg>
                    ),
                  },
                  {
                    id: 'TikTok',
                    bg: 'from-[#2b2d42] to-[#0d0e17]',
                    svg: (
                      <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white">
                        <path d="M16.6 5.8A4.3 4.3 0 0 1 15.2 3h-3v11.6a2.3 2.3 0 1 1-1.6-2.2V9.3a5.3 5.3 0 1 0 4.6 5.3V8.7a7.2 7.2 0 0 0 4.2 1.4V7.2a4.3 4.3 0 0 1-2.8-1.4z" />
                      </svg>
                    ),
                  },
                  {
                    id: 'YouTube',
                    bg: 'from-[#ff3b3b] to-[#b80d0d]',
                    svg: (
                      <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white">
                        <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-4.8zM10 15.2V8.8l5.2 3.2-5.2 3.2z" />
                      </svg>
                    ),
                  },
                ].map((soc) => (
                  <button
                    key={soc.id}
                    type="button"
                    aria-label={soc.id}
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      showToast(`Follow us on ${soc.id} for weekly gifts!`);
                    }}
                    className={`w-12 h-12 rounded-xl bg-gradient-to-b ${soc.bg} border-2 border-white/75 shadow-md flex items-center justify-center cursor-pointer active:scale-95 transition-transform`}
                  >
                    {soc.svg}
                  </button>
                ))}
              </div>
            </div>

            {/* Legal Buttons */}
            <div className="flex items-center justify-center gap-3 mt-0.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setLegalDoc('privacy');
                }}
                className="wz-btn-blue px-4 sm:px-5 h-9 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setLegalDoc('terms');
                }}
                className="wz-btn-blue px-4 sm:px-5 h-9 rounded-xl font-extrabold text-xs sm:text-sm cursor-pointer"
              >
                Terms of Use
              </button>
            </div>

            {/* Version Footer */}
            <button
              type="button"
              onClick={copyVersion}
              className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-white/75 hover:text-white cursor-pointer mt-0.5"
            >
              <span>v6.33.3, {lang}, click to copy</span>
              <span aria-hidden="true">📋</span>
            </button>
          </div>
        )}

        {/* TAB 2: ARENA (Matches screenshot 193633) */}
        {tab === 'arena' && (
          <div className="max-w-5xl mx-auto h-full flex flex-row gap-3 sm:gap-5 items-stretch">
            {/* Left Controls Column (Matches screenshot 193633) */}
            <div className="w-44 sm:w-56 shrink-0 flex flex-col justify-center gap-3.5 px-1">
              {/* Mini-map position with center swap icon */}
              <div className="flex flex-col items-center gap-2 pb-3 border-b border-white/20">
                <span className="text-xs sm:text-sm font-extrabold text-white wz-text-stroke text-center">
                  Mini-map position
                </span>
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ minimapPos: 'left' });
                    }}
                    className={`text-xs sm:text-sm font-extrabold cursor-pointer transition-opacity ${
                      s.minimapPos === 'left' ? 'text-white opacity-100' : 'text-white/55'
                    }`}
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    aria-label="Swap mini-map position"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ minimapPos: s.minimapPos === 'left' ? 'right' : 'left' });
                    }}
                    className="wz-btn-blue w-9 h-9 rounded-lg border-2 border-[#c2deff] flex items-center justify-center text-white text-base font-black cursor-pointer active:scale-95"
                  >
                    ⇄
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ minimapPos: 'right' });
                    }}
                    className={`text-xs sm:text-sm font-extrabold cursor-pointer transition-opacity ${
                      s.minimapPos === 'right' ? 'text-white opacity-100' : 'text-white/55'
                    }`}
                  >
                    Right
                  </button>
                </div>
              </div>

              {/* Mini-map size (recessed dark blue active, raised light blue inactive) */}
              <div className="flex flex-col items-center gap-2 pb-3 border-b border-white/20">
                <span className="text-xs sm:text-sm font-extrabold text-white wz-text-stroke text-center">
                  Mini-map size
                </span>
                <div className="flex items-center justify-center gap-2">
                  {([1, 1.2, 1.5] as const).map((sz) => {
                    const active = s.minimapSize === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          haptics.pickup();
                          onUpdateSettings({ minimapSize: sz });
                        }}
                        className={`w-11 sm:w-12 h-9 sm:h-10 rounded-lg text-xs sm:text-sm font-black tabular-nums cursor-pointer transition-all ${
                          active
                            ? 'bg-[#2a4f96] border border-[#8bb5f5]/70 text-white shadow-inner'
                            : 'bg-gradient-to-b from-[#6fa3f2] to-[#4b7ed1] border border-[#b8d4ff]/80 text-white/80 shadow-[0_3px_0_#294d8f]'
                        }`}
                      >
                        x{sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interface & Overlay switches */}
              <div className="flex flex-col gap-2.5 px-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-extrabold text-white">Interface</span>
                  <ToggleSwitch
                    checked={s.showInterface}
                    label="Interface"
                    onToggle={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ showInterface: !s.showInterface });
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-extrabold text-white">Overlay</span>
                  <ToggleSwitch
                    checked={s.showOverlay}
                    label="Overlay"
                    onToggle={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ showOverlay: !s.showOverlay });
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right Large Dark-Blue Arena Preview */}
            <div className="relative flex-1 min-h-[220px] rounded-2xl border-3 border-[#8cbcff] bg-[#0e346b] overflow-hidden shadow-xl">
              {/* Subtle hexagonal/grid background pattern */}
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #5da4ff 1px, transparent 1px), linear-gradient(to bottom, #5da4ff 1px, transparent 1px)',
                  backgroundSize: '26px 26px',
                }}
              />

              {/* Optional Overlay vignette */}
              {s.showOverlay && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at center, transparent 48%, rgba(4, 14, 38, 0.55) 100%)',
                  }}
                />
              )}

              {/* Scattered Food */}
              {PREVIEW_FOODS.map((f, idx) => (
                <span
                  key={idx}
                  className="absolute rounded-full shadow-sm"
                  style={{
                    left: `${f.x}%`,
                    top: `${f.y}%`,
                    width: `${f.s}px`,
                    height: `${f.s}px`,
                    backgroundColor: f.c,
                  }}
                />
              ))}

              {/* Center Player Worm */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <WormPreviewCanvas
                  skin={skin}
                  custom={save.customAppearance}
                  mode="body"
                  width={220}
                  height={92}
                />
              </div>

              {/* Top-10 Leaderboard */}
              {s.showInterface && (
                <div
                  className={`absolute top-2 ${
                    s.minimapPos === 'left' ? 'right-2' : 'left-2'
                  } w-36 sm:w-44 rounded-lg bg-[#07193a]/75 border border-white/15 px-2 py-1.5 text-[8px] sm:text-[9px] text-white leading-tight`}
                >
                  <div className="font-black text-[#ffe838] mb-0.5 truncate">
                    Top players (in the arena: 130)
                  </div>
                  {PREVIEW_LEADERS.map((entry) => (
                    <div key={entry.rank} className="flex items-center justify-between gap-1 tabular-nums">
                      <span className="truncate text-white/90">
                        {entry.rank}. {entry.name}
                      </span>
                      <span className="font-bold text-white/80 shrink-0">{entry.score}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Coin Counter Pill + Minimap */}
              {s.showInterface && (
                <div
                  className={`absolute top-2 ${
                    s.minimapPos === 'left' ? 'left-2 items-start' : 'right-2 items-end'
                  } flex flex-col gap-1.5`}
                >
                  <div className="flex items-center gap-1 rounded-lg bg-[#07193a]/80 border border-white/20 px-2 py-0.5 text-[10px] font-black text-white tabular-nums">
                    <CoinIcon size={13} />
                    <span>{save.coins.toLocaleString()}</span>
                  </div>
                  <div
                    className="relative rounded-lg bg-[#061533]/85 border-2 border-[#78b3ff]/80 transition-all"
                    style={{ width: `${mapScalePx}px`, height: `${mapScalePx}px` }}
                  >
                    <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#3cff4f] shadow" />
                    <span className="absolute top-[28%] left-[32%] w-1 h-1 rounded-full bg-[#ff5c5c]" />
                    <span className="absolute top-[66%] left-[64%] w-1 h-1 rounded-full bg-[#ffe838]" />
                  </div>
                </div>
              )}

              {/* Bottom 3 Power-up Buttons */}
              {s.showInterface && (
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-2.5">
                  {[
                    { icon: '🧲', label: 'Magnet' },
                    { icon: '⚡', label: 'Speed' },
                    { icon: '🔍', label: 'Zoom' },
                  ].map((p) => (
                    <div
                      key={p.label}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-b from-[#45a2ff] to-[#1a56c4] border-2 border-[#d4ecff] flex items-center justify-center text-sm shadow"
                      title={p.label}
                    >
                      {p.icon}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CONTROLS (Matches screenshot 193651) */}
        {tab === 'controls' && (
          <div className="max-w-5xl mx-auto h-full flex flex-row gap-3 sm:gap-5 items-stretch">
            {/* Left Column: Handedness swap + 2x2 Preset Tiles (Matches screenshot 193651) */}
            <div className="w-44 sm:w-56 shrink-0 flex flex-col justify-center gap-3 px-1">
              <div className="flex flex-col items-center gap-1.5 pb-2.5 border-b border-white/20">
                <span className="text-xs sm:text-sm font-extrabold text-white wz-text-stroke">
                  Controls
                </span>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ handedness: 'left' });
                    }}
                    className={`text-[10px] sm:text-xs font-extrabold leading-tight text-right cursor-pointer ${
                      s.handedness === 'left' ? 'text-white' : 'text-white/55'
                    }`}
                  >
                    Left-
                    <br />
                    handed
                  </button>
                  <button
                    type="button"
                    aria-label="Swap left/right handed controls"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ handedness: s.handedness === 'left' ? 'right' : 'left' });
                    }}
                    className="wz-btn-blue w-9 h-9 rounded-lg border-2 border-[#c2deff] flex items-center justify-center text-white text-base font-black cursor-pointer shrink-0 active:scale-95"
                  >
                    ⇄
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.pickup();
                      onUpdateSettings({ handedness: 'right' });
                    }}
                    className={`text-[10px] sm:text-xs font-extrabold leading-tight text-left cursor-pointer ${
                      s.handedness === 'right' ? 'text-white' : 'text-white/55'
                    }`}
                  >
                    Right-
                    <br />
                    handed
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {CONTROL_PRESETS.map((preset) => {
                  const isActive = s.controlPreset === preset.id;
                  const isPreview = previewPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        haptics.pickup();
                        setPreviewPreset(preset.id);
                      }}
                      className={`relative rounded-xl pt-4 pb-2 px-1.5 flex flex-col items-center justify-center gap-1 cursor-pointer border-[2.5px] transition-all bg-[#20519e] ${
                        isPreview
                          ? 'border-[#72ff59] shadow-[0_0_12px_rgba(114,255,89,0.55)]'
                          : 'border-[#a9ccff]/80 hover:bg-[#275eb5]'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute top-0 left-0 px-1.5 py-0.5 rounded-tl-[9px] rounded-br-lg bg-[#d9eaff] text-[8px] font-black text-[#1a3d7a] leading-none">
                          Selected
                        </span>
                      )}
                      <ControlPresetGlyph preset={preset.id} />
                      <span className="text-[10px] font-black text-white leading-none">
                        {preset.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Large Dark-Blue Controls Preview */}
            <div className="relative flex-1 min-h-[220px] rounded-2xl border-3 border-[#8cbcff] bg-[#0e346b] overflow-hidden shadow-xl">
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, #5da4ff 1px, transparent 1px), linear-gradient(to bottom, #5da4ff 1px, transparent 1px)',
                  backgroundSize: '26px 26px',
                }}
              />

              {PREVIEW_FOODS.slice(0, 7).map((f, idx) => (
                <span
                  key={idx}
                  className="absolute rounded-full"
                  style={{
                    left: `${f.x}%`,
                    top: `${f.y}%`,
                    width: `${f.s}px`,
                    height: `${f.s}px`,
                    backgroundColor: f.c,
                  }}
                />
              ))}

              {/* Center Worm */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <WormPreviewCanvas
                  skin={skin}
                  custom={save.customAppearance}
                  mode="body"
                  width={220}
                  height={92}
                />
              </div>

              {/* Orange Touch Guide Overlay */}
              {previewPreset === 'follow' ? (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="translate-x-20 -translate-y-4 flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full border-3 border-[#ff9f1c] bg-[#ff9f1c]/20 flex items-center justify-center text-xl">
                      👆
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Steering ring + hand */}
                  <div
                    className={`absolute bottom-5 ${
                      isLeftHanded ? 'right-6' : 'left-6'
                    } w-18 h-18 rounded-full border-[2.5px] ${
                      previewPreset === 'floating' ? 'border-dashed' : 'border-solid'
                    } border-[#ff9f1c] flex items-center justify-center pointer-events-none`}
                  >
                    <div className="w-4 h-4 rounded-full bg-[#ff9f1c] shadow" />
                    <span className="absolute -bottom-3 -left-1 text-xl drop-shadow">👆</span>
                  </div>
                  {/* Boost double-chevron ring + hand */}
                  <div
                    className={`absolute bottom-5 ${
                      isLeftHanded ? 'left-6' : 'right-6'
                    } w-18 h-18 rounded-full border-[2.5px] border-[#ff9f1c] flex items-center justify-center pointer-events-none`}
                  >
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ff9f1c" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 13 L12 6 L19 13" />
                      <path d="M5 19 L12 12 L19 19" />
                    </svg>
                    <span className="absolute -bottom-3 -right-1 text-xl drop-shadow">👆</span>
                  </div>
                </>
              )}

              {/* Bottom-center glossy green Select button (exact match to screenshot 193651) */}
              {previewPreset !== s.controlPreset && (
                <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      haptics.reward();
                      onUpdateSettings({ controlPreset: previewPreset });
                      showToast('Control style updated');
                    }}
                    className="wz-btn-green px-8 h-10 sm:h-11 rounded-xl border-2 border-[#c2ffc9] font-display text-base sm:text-xl font-bold text-white wz-text-stroke cursor-pointer shadow-lg"
                  >
                    Select
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: LANGUAGE (Matches screenshot 193656 — recessed dark active + raised glossy blue 4x5 grid) */}
        {tab === 'language' && (
          <div className="max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5 pb-4 pt-1">
            {LANGUAGES.map((item) => {
              const active = s.language === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    haptics.pickup();
                    onUpdateSettings({ language: item.code });
                  }}
                  className={`h-11 sm:h-12 px-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center cursor-pointer transition-all ${
                    active
                      ? 'bg-[#2c5299] border border-[#91b9f7]/80 text-white shadow-inner'
                      : 'bg-gradient-to-b from-[#6ea2f2] to-[#4b7ed1] border border-[#b9d5ff]/85 text-[#dceaff] shadow-[0_3px_0_#264887] active:translate-y-[1px]'
                  }`}
                >
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* In-App Privacy Policy / Terms of Use Dialog */}
      {legalDoc && (
        <div
          className="absolute inset-0 z-[60] bg-black/65 flex items-center justify-center p-4"
          onClick={() => setLegalDoc(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#142966] border-3 border-[#8cbcff] p-4 flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#ffe838] wz-text-stroke">
                {legalDoc === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}
              </h2>
              <CloseOrangeButton onClick={() => setLegalDoc(null)} />
            </div>
            <div className="text-xs sm:text-sm font-semibold text-white/90 leading-relaxed max-h-56 overflow-y-auto wz-scroll pr-1">
              {legalDoc === 'privacy'
                ? 'Game progress, profile name, selected skins, stats, and preferences are stored locally on your device. No personal contact details or sensitive files are collected or sold.'
                : 'Play fairly, choose respectful nicknames, and enjoy the arena. Virtual coins, potions, and skins are in-game items with no real-world monetary value.'}
            </div>
            <button
              type="button"
              onClick={() => setLegalDoc(null)}
              className="wz-btn-green h-9 rounded-xl font-black text-xs text-white cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
