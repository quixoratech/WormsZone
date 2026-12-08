import React, { useEffect, useRef } from 'react';
import { getDailyStreakStatus } from '../game/dailyStreak';
import { ARENA_THEMES, getSkinById, tr } from '../game/data';
import { drawWormFace, getWormSegmentStamps } from '../game/sprites';
import { xpForNextLevel } from '../game/storage';
import type { ActiveModal, PlayerSave } from '../game/types';
import { AppleIcon, CoinIcon, WormPreviewCanvas, WormsZoneLogo } from './Icons';

interface LobbyScreenProps {
  save: PlayerSave;
  paused: boolean;
  isRotated: boolean;
  onToggleOrientation: () => void;
  onOpenModal: (modal: ActiveModal) => void;
  onOpenShopTab: (tab: 'offers' | 'energy' | 'coins' | 'powerups') => void;
  onQuickPlay: () => void;
  onOpenOnline: () => void;
  onShare: () => void;
  unclaimedAchievements: number;
  claimableDailyMissions: number;
  hasFreeChest: boolean;
}

const AMBIENT_ORBS = [
  { x: 0.12, y: 0.28, r: 4.5, spd: 0.42, phase: 0.2, color: 'rgba(124, 243, 255, 0.34)' },
  { x: 0.22, y: 0.72, r: 3.5, spd: 0.36, phase: 1.7, color: 'rgba(255, 232, 56, 0.30)' },
  { x: 0.34, y: 0.20, r: 3.2, spd: 0.51, phase: 2.9, color: 'rgba(255, 92, 184, 0.30)' },
  { x: 0.68, y: 0.22, r: 4.0, spd: 0.44, phase: 0.9, color: 'rgba(124, 243, 255, 0.30)' },
  { x: 0.81, y: 0.68, r: 4.8, spd: 0.38, phase: 2.1, color: 'rgba(255, 232, 56, 0.28)' },
  { x: 0.89, y: 0.35, r: 3.4, spd: 0.48, phase: 4.1, color: 'rgba(148, 255, 110, 0.28)' },
  { x: 0.45, y: 0.78, r: 3.0, spd: 0.34, phase: 5.0, color: 'rgba(255, 92, 184, 0.26)' },
  { x: 0.58, y: 0.16, r: 3.6, spd: 0.46, phase: 3.5, color: 'rgba(255, 232, 56, 0.26)' },
];

export function LobbyScreen({
  save,
  paused,
  isRotated,
  onToggleOrientation,
  onOpenModal,
  onOpenShopTab,
  onQuickPlay,
  onOpenOnline,
  onShare,
  unclaimedAchievements,
  claimableDailyMissions,
  hasFreeChest,
}: LobbyScreenProps) {
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lang = save.settings.language;
  const skin = getSkinById(save.selectedSkinId);
  const skinLevel = Math.max(1, Math.min(5, save.skinLevels?.[skin.id] ?? 1));
  const arenaTheme = ARENA_THEMES[save.arenaTheme] ?? ARENA_THEMES.classic_blue;
  const streak = getDailyStreakStatus(save.dailyStreak);
  const xpNeeded = xpForNextLevel(save.level);
  const xpPct = Math.min(100, Math.round((save.xp / xpNeeded) * 100));
  const isLowQuality = save.settings.quality === 'low';

  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;
    const ctx =
      canvas.getContext('2d', { alpha: false }) ||
      canvas.getContext('2d');
    if (!ctx) return;

    const buildBrickTile = () => {
      const t = document.createElement('canvas');
      t.width = 220;
      t.height = 128;
      const tc = t.getContext('2d')!;
      const grad = tc.createLinearGradient(0, 0, 220, 128);
      grad.addColorStop(0, '#ff35b8');
      grad.addColorStop(0.5, '#19e6ff');
      grad.addColorStop(1, '#d926ff');
      tc.fillStyle = grad;
      tc.fillRect(0, 0, 220, 128);

      const drawBrick = (x: number, y: number, w: number, h: number) => {
        const bg = tc.createLinearGradient(x, y, x, y + h);
        bg.addColorStop(0, '#293596');
        bg.addColorStop(0.55, '#19226b');
        bg.addColorStop(1, '#121850');
        tc.fillStyle = bg;
        tc.beginPath();
        tc.roundRect(x, y, w, h, 8);
        tc.fill();
        tc.strokeStyle = 'rgba(130, 195, 255, 0.22)';
        tc.lineWidth = 2;
        tc.stroke();
        tc.strokeStyle = 'rgba(8, 12, 42, 0.32)';
        tc.lineWidth = 1.5;
        tc.beginPath();
        tc.moveTo(x + w * 0.24, y + 6);
        tc.lineTo(x + w * 0.32, y + h * 0.45);
        tc.stroke();
      };

      drawBrick(7, 7, 102, 50);
      drawBrick(116, 7, 97, 50);
      drawBrick(-48, 68, 102, 50);
      drawBrick(62, 68, 102, 50);
      drawBrick(172, 68, 98, 50);
      return t;
    };

    const brickTile = buildBrickTile();
    // Pre-bake entire static brick + vignette + center stage glow ONCE per resize!
    const bakedBg = document.createElement('canvas');
    const bctx = bakedBg.getContext('2d', { alpha: false }) || bakedBg.getContext('2d');

    let w = 800;
    let h = 400;

    const resize = () => {
      if (isRotated) {
        w = Math.max(320, Math.floor(window.innerHeight));
        h = Math.max(240, Math.floor(window.innerWidth));
      } else {
        w = Math.max(320, Math.floor(canvas.parentElement?.clientWidth || window.innerWidth));
        h = Math.max(240, Math.floor(canvas.parentElement?.clientHeight || window.innerHeight));
      }
      canvas.width = w;
      canvas.height = h;
      bakedBg.width = w;
      bakedBg.height = h;

      if (bctx) {
        const pat = bctx.createPattern(brickTile, 'repeat');
        if (pat) {
          bctx.fillStyle = pat;
          bctx.fillRect(0, 0, w, h);
        } else {
          bctx.fillStyle = '#182266';
          bctx.fillRect(0, 0, w, h);
        }

        // Soft luminous center arena spotlight behind the worm & logo
        const spot = bctx.createRadialGradient(
          w / 2,
          h * 0.44,
          Math.min(w, h) * 0.04,
          w / 2,
          h * 0.46,
          Math.max(w, h) * 0.42
        );
        spot.addColorStop(0, 'rgba(62, 180, 255, 0.24)');
        spot.addColorStop(0.55, 'rgba(28, 72, 175, 0.08)');
        spot.addColorStop(1, 'rgba(10, 14, 48, 0)');
        bctx.fillStyle = spot;
        bctx.fillRect(0, 0, w, h);

        // Edge vignette for crisp UI readability
        const vig = bctx.createRadialGradient(
          w / 2,
          h * 0.46,
          Math.min(w, h) * 0.16,
          w / 2,
          h / 2,
          Math.max(w, h) * 0.72
        );
        vig.addColorStop(0, 'rgba(12, 22, 78, 0.04)');
        vig.addColorStop(1, 'rgba(5, 8, 32, 0.66)');
        bctx.fillStyle = vig;
        bctx.fillRect(0, 0, w, h);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const customAcc = save.customAppearance.accessory;
    const headAccessory =
      customAcc && customAcc !== 'none' ? customAcc : skin.headAccessory;
    const effSkin =
      skin.id === 'mony'
        ? {
            ...skin,
            primary: save.customAppearance.color,
            secondary: save.customAppearance.secondary,
            pattern: save.customAppearance.pattern,
            eyeStyle: save.customAppearance.eyeStyle,
            mouthStyle: save.customAppearance.mouthStyle,
            headAccessory,
          }
        : { ...skin, headAccessory };

    const stamps = getWormSegmentStamps(
      `${effSkin.id}_${effSkin.primary}_${effSkin.secondary}_${effSkin.pattern}`,
      effSkin.primary,
      effSkin.secondary,
      effSkin.accent,
      effSkin.pattern
    );

    const hasAura = skinLevel >= 3 && save.customAppearance.auraEnabled !== false;

    const drawFrame = (t: number) => {
      // Single ultra-fast blit of the pre-baked neon brick + vignette backdrop
      ctx.drawImage(bakedBg, 0, 0);

      // Lightweight floating ambient orbs (skipped on 'low' quality for max battery/FPS)
      if (!isLowQuality) {
        for (let i = 0; i < AMBIENT_ORBS.length; i++) {
          const o = AMBIENT_ORBS[i];
          const ox = o.x * w + Math.sin(t * o.spd + o.phase) * 14;
          const oy = o.y * h + Math.cos(t * (o.spd * 0.85) + o.phase) * 10;
          ctx.fillStyle = o.color;
          ctx.beginPath();
          ctx.arc(ox, oy, o.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Live animated peeking worm behind "To battle!"
      const r = Math.min(26, Math.max(15, h * 0.054));
      const d = r * 2.46;
      const baseX = w / 2 + Math.sin(t * 1.05) * 14;
      const baseY = h * 0.56;
      const segs = 11;

      if (hasAura) {
        const auraR = r * (1.38 + Math.sin(t * 4) * 0.07);
        ctx.save();
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = effSkin.accent || '#ffe838';
        for (let i = segs - 1; i >= 0; i -= 2) {
          const f = i / (segs - 1);
          const sx = baseX - (1 - f) * 22 + Math.sin(t * 2.05 - f * 2.2) * 11 * (1 - f);
          const sy = baseY - (1 - f) * (h * 0.18);
          ctx.beginPath();
          ctx.arc(sx, sy, auraR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      for (let i = segs - 1; i >= 0; i--) {
        const f = i / (segs - 1);
        const sx = baseX - (1 - f) * 22 + Math.sin(t * 2.05 - f * 2.2) * 11 * (1 - f);
        const sy = baseY - (1 - f) * (h * 0.18);
        ctx.drawImage(stamps[i & 3], sx - d / 2, sy - d / 2, d, d);
      }

      const headX = baseX - 22 + Math.sin(t * 2.05) * 11;
      const headY = baseY - h * 0.18;
      ctx.save();
      ctx.translate(headX, headY);
      ctx.rotate(-1.35 + Math.sin(t * 1.45) * 0.22);
      drawWormFace(
        ctx,
        r,
        effSkin.eyeStyle,
        effSkin.mouthStyle,
        effSkin.accent,
        effSkin.headAccessory,
        Math.sin(t) * 0.28,
        0
      );
      ctx.restore();
    };

    drawFrame(0);
    if (paused) {
      return () => window.removeEventListener('resize', resize);
    }

    let raf = 0;
    const start = performance.now();
    let lastDraw = 0;
    // Cap lobby loop to ~30fps on low quality and ~60fps otherwise for cool, lag-free phones
    const minFrameMs = isLowQuality ? 32 : 15;

    const tick = (ts: number) => {
      if (!document.hidden && ts - lastDraw >= minFrameMs) {
        lastDraw = ts;
        drawFrame((ts - start) / 1000);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [skin, skinLevel, save.customAppearance, paused, isRotated, isLowQuality]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      <canvas ref={bgCanvasRef} className="absolute inset-0 w-full h-full block" />

      <div className="relative z-10 w-full h-full flex flex-col justify-between p-2.5 sm:p-4">
        {/* Top Row: Profile & quick stats left, Energy + Coins + shortcuts right */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col items-start gap-1.5">
            <button
              type="button"
              onClick={() => onOpenModal('PROFILE')}
              className="flex items-start gap-2 group cursor-pointer text-left"
            >
              <div
                className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-b ${
                  save.avatarFrame === 'emerald'
                    ? 'from-[#20d46c] to-[#0a6b35] border-[#96ffbf]'
                    : save.avatarFrame === 'cyber'
                      ? 'from-[#22d3ee] to-[#1d4ed8] border-[#a5f3fc]'
                      : save.avatarFrame === 'royal'
                        ? 'from-[#a855f7] to-[#4c1d95] border-[#e9d5ff]'
                        : save.avatarFrame === 'crimson'
                          ? 'from-[#f43f5e] to-[#881337] border-[#fecdd3]'
                          : save.avatarFrame === 'rainbow'
                            ? 'from-[#ff5f6d] via-[#ffc371] to-[#24c6dc] border-white'
                            : 'from-[#f5a21d] to-[#b86707] border-[#ffd86b]'
                } border-[3px] shadow-lg flex items-center justify-center shrink-0 group-active:scale-95 transition-transform duration-100`}
              >
                <WormPreviewCanvas
                  skin={skin}
                  custom={save.customAppearance}
                  mode="face"
                  width={42}
                  height={42}
                />
                <span className="absolute -bottom-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-md bg-[#e07a09] border-2 border-[#ffe285] text-[11px] font-black flex items-center justify-center tabular-nums shadow">
                  {save.level}
                </span>
                {unclaimedAchievements > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#ff2e4c] border-2 border-white text-[8px] font-black text-white flex items-center justify-center leading-none tabular-nums">
                    {unclaimedAchievements > 9 ? '9+' : unclaimedAchievements}
                  </span>
                )}
              </div>
              <div className="pt-0.5">
                <div className="w-24 sm:w-36 h-3.5 rounded-full bg-[#0d1742]/92 border-2 border-[#f2be42] overflow-hidden shadow-inner">
                  <div
                    className="h-full bg-gradient-to-r from-[#3ee040] to-[#98ff4f]"
                    style={{ width: `${Math.max(4, xpPct)}%` }}
                  />
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-xs sm:text-sm font-extrabold text-white wz-text-stroke truncate max-w-[140px] sm:max-w-[195px]">
                  {save.countryFlag && save.countryFlag !== '🌐' && (
                    <span className="text-xs leading-none shrink-0" aria-hidden="true">
                      {save.countryFlag}
                    </span>
                  )}
                  <span className="truncate">{save.nickname}</span>
                </div>
                <div className="flex items-center gap-2 text-[9px] sm:text-[10px] font-black text-white/85 tabular-nums">
                  <span className="text-[#ffe838]">
                    🏆 {save.stats.bestScore.toLocaleString()}
                  </span>
                  <span className="text-[#7cf3ff]">
                    ⚔️ {save.stats.wormsDefeated.toLocaleString()}
                  </span>
                </div>
              </div>
            </button>

            {/* Compact active Arena Theme indicator chip (tapping opens Workshop) */}
            <button
              type="button"
              onClick={() => onOpenModal('WORKSHOP')}
              className="hidden sm:inline-flex items-center gap-1.5 bg-[#0b1847]/80 border border-white/18 rounded-lg px-2 py-0.5 text-[10px] font-extrabold text-white/90 active:scale-95 transition-transform duration-100 cursor-pointer"
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                style={{ background: arenaTheme.bg }}
              />
              <span>{arenaTheme.name}</span>
            </button>
          </div>

          {/* Right Currency cluster */}
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <div className="flex items-center">
                <div className="relative flex items-center bg-[#0d1742]/92 border border-white/15 rounded-l-lg pl-6 pr-2.5 h-7 sm:h-8">
                  <AppleIcon size={28} className="absolute -left-2 drop-shadow" />
                  <span className="text-xs font-black tabular-nums whitespace-nowrap">
                    {save.apples}/{save.maxApples}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenShopTab('energy')}
                  aria-label="Buy energy"
                  className="wz-btn-blue w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-white text-lg font-black leading-none cursor-pointer"
                >
                  +
                </button>
              </div>

              <div className="flex items-center">
                <div className="relative flex items-center bg-[#0d1742]/92 border border-white/15 rounded-l-lg pl-6 pr-2.5 h-7 sm:h-8 min-w-[68px] sm:min-w-[92px] justify-end">
                  <CoinIcon size={26} className="absolute -left-2 drop-shadow" />
                  <span className="text-xs font-black tabular-nums whitespace-nowrap">
                    {save.coins.toLocaleString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenShopTab('coins')}
                  aria-label="Open coin shop"
                  className="wz-btn-blue w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-white text-lg font-black leading-none cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            {/* Daily Streak + Daily Quests + Shop Special Offer Shortcuts */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => onOpenModal('DAILY_STREAK')}
                aria-label="Open Daily Login Streak"
                className="relative flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-b from-[#ff9f1c] to-[#c2410c] border-2 border-[#fff099] shadow-lg active:scale-95 transition-transform duration-100 cursor-pointer"
              >
                {streak.canClaim && (
                  <span className="absolute -top-1.5 -right-1.5 px-1 h-4 rounded-full bg-[#35ff42] border-2 border-white text-[8px] font-black text-[#06240c] flex items-center justify-center leading-none">
                    !
                  </span>
                )}
                <span className="text-lg sm:text-xl leading-none" aria-hidden="true">
                  🔥
                </span>
                <span className="text-[9px] font-black text-[#fff7c2] mt-0.5 leading-none uppercase tabular-nums">
                  {streak.activeStreak > 0 ? `Day ${streak.activeStreak}` : 'Streak'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenModal('DAILY_MISSIONS')}
                aria-label="Open Daily Quests"
                className="relative flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-b from-[#3b82f6] to-[#1d4ed8] border-2 border-[#ffe07a] shadow-lg active:scale-95 transition-transform duration-100 cursor-pointer"
              >
                {claimableDailyMissions > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#35ff42] border-2 border-white text-[9px] font-black text-[#06240c] flex items-center justify-center leading-none tabular-nums">
                    {claimableDailyMissions}
                  </span>
                )}
                <span className="text-lg sm:text-xl leading-none" aria-hidden="true">
                  📋
                </span>
                <span className="text-[9px] font-black text-[#fff394] mt-0.5 leading-none uppercase">
                  Quests
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenShopTab('offers')}
                className="relative flex flex-col items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-b from-[#ff5c7a] to-[#b81b3e] border-2 border-[#ffe07a] shadow-lg active:scale-95 transition-transform duration-100 cursor-pointer"
              >
                {hasFreeChest && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#35ff42] border-2 border-white" />
                )}
                <span className="text-lg sm:text-xl leading-none" aria-hidden="true">
                  🎁
                </span>
                <span className="text-[9px] font-black text-[#fff394] mt-0.5 leading-none uppercase">
                  {hasFreeChest ? 'FREE' : tr(lang, 'shop')}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Center Hero: Logo + peeking worm gap + Big Green "To battle!" + Online 10P */}
        <div className="flex flex-col items-center justify-center -mt-4 pointer-events-none">
          <WormsZoneLogo
            className={`${isLowQuality ? '' : 'wz-float'} max-w-[92vw]`}
          />

          <div className="h-[14px] sm:h-[26px] md:h-[38px]" />

          <div className="pointer-events-auto flex items-center justify-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onOpenModal('MODES')}
              className={`wz-btn-battle ${isLowQuality ? '' : 'wz-shimmer'} relative w-[186px] sm:w-[252px] h-[48px] sm:h-[62px] rounded-[18px] flex items-center justify-center cursor-pointer active:scale-[0.97] transition-transform duration-100`}
            >
              <span
                className="absolute top-1.5 left-3.5 w-8 h-2 rounded-full bg-white/75 pointer-events-none"
                aria-hidden="true"
              />
              <span
                className="absolute top-1.5 left-13 w-2 h-2 rounded-full bg-white/75 pointer-events-none"
                aria-hidden="true"
              />
              <span className="font-display text-2xl sm:text-4xl font-bold text-white wz-text-stroke-heavy tracking-wide whitespace-nowrap">
                {tr(lang, 'toBattle')}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenOnline}
              className="wz-btn-online relative px-3 sm:px-4 h-[48px] sm:h-[62px] rounded-[16px] flex flex-col items-center justify-center cursor-pointer shrink-0 active:scale-[0.97] transition-transform duration-100"
            >
              <span className="text-sm sm:text-base leading-none font-display font-bold text-white wz-text-stroke whitespace-nowrap">
                🌐 Online
              </span>
              <span className="mt-0.5 text-[9px] sm:text-[11px] font-black text-[#fff394] wz-text-stroke leading-none whitespace-nowrap">
                10P LOBBY
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Top Players + Bonus left, Active Skin + Workshop center, Rotate + Share + Settings right */}
        <div className="flex items-end justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenModal('LEADERBOARD')}
              aria-label="Top players"
              className="wz-icon-gold w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform duration-100"
            >
              <svg width="24" height="24" viewBox="0 0 32 32" fill="#ffffff" aria-hidden="true">
                <rect x="4" y="16" width="7" height="11" rx="1.5" />
                <rect x="12.5" y="9" width="7" height="18" rx="1.5" />
                <rect x="21" y="19" width="7" height="8" rx="1.5" />
                <text x="16" y="19" textAnchor="middle" fill="#1860bd" fontSize="8" fontWeight="900">1</text>
              </svg>
            </button>

            <button
              type="button"
              onClick={() => onOpenModal('PROFILE')}
              aria-label="Achievements"
              className="relative wz-icon-gold w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center text-lg sm:text-xl cursor-pointer active:scale-95 transition-transform duration-100"
            >
              <span aria-hidden="true">🏅</span>
              {unclaimedAchievements > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-[#35ff42] border-2 border-white text-[8px] font-black text-[#06240c] flex items-center justify-center leading-none tabular-nums">
                  {unclaimedAchievements > 9 ? '9+' : unclaimedAchievements}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-col items-center">
            <div className="mb-1 inline-flex items-center gap-1.5 bg-[#09153f]/85 border border-[#72b0ff]/45 rounded-lg px-2.5 py-0.5 text-[10px] font-black text-white shadow">
              <span className="text-[#ffe838]">{skin.name}</span>
              <span className="text-white/60">·</span>
              <span className="text-[#7cf3ff] tabular-nums">Lv.{skinLevel}</span>
              {skin.ability && (
                <span className="hidden sm:inline text-[#a8ff78]">
                  {skin.ability.icon} {skin.ability.name}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onOpenModal('WORKSHOP')}
              className="wz-btn-blue px-7 sm:px-11 h-9 sm:h-10 rounded-xl border-[2.5px] border-[#f5a614] font-extrabold text-xs sm:text-base text-white wz-text-stroke whitespace-nowrap cursor-pointer active:scale-95 transition-transform duration-100"
            >
              {tr(lang, 'workshop')}
            </button>
            <span className="mt-0.5 text-[10px] sm:text-xs font-bold text-white/90 wz-text-stroke whitespace-nowrap">
              {tr(lang, 'chooseSkin')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleOrientation}
              title="Rotate screen / Fullscreen landscape"
              aria-label="Toggle landscape orientation"
              className="wz-icon-gold w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center text-lg font-black cursor-pointer active:scale-95 transition-transform duration-100"
            >
              ⟳
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-label="Share"
              className="wz-icon-gold w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform duration-100"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="18" cy="5" r="2.7" fill="#ffffff" />
                <circle cx="6" cy="12" r="2.7" fill="#ffffff" />
                <circle cx="18" cy="19" r="2.7" fill="#ffffff" />
                <line x1="8.6" y1="10.7" x2="15.4" y2="6.3" />
                <line x1="8.6" y1="13.3" x2="15.4" y2="17.7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('SETTINGS')}
              aria-label="Settings"
              className="wz-icon-gold w-11 h-11 sm:w-13 sm:h-13 rounded-xl flex items-center justify-center cursor-pointer active:scale-95 transition-transform duration-100"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
                <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.48.48 0 0 0-.48.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87a.48.48 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <button type="button" onClick={onQuickPlay} className="sr-only">
        Start Infinity Mode
      </button>
    </div>
  );
}
