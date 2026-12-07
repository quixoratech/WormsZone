import React, { useEffect, useRef, useState } from 'react';
import {
  ARENA_THEMES,
  CUSTOM_COLORS,
  CUSTOM_STYLE_PRESETS,
  EMOTES,
  FOOD_THEMES,
  getSkinById,
  HEAD_ACCESSORIES,
  POTION_INFO,
  POTION_LIST,
  tr,
  TRAIL_STYLES,
  WORM_SKINS,
} from '../game/data';
import { drawWormFace, getFloorPatternTile, getSprites, getWormSegmentStamps } from '../game/sprites';
import {
  customItemKey,
  getCustomItemCost,
  getSkinBonuses,
  getSkinUpgradeCost,
  MAX_SKIN_LEVEL,
  type CustomItemCategory,
} from '../game/storage';
import type {
  ArenaThemeId,
  CustomAppearance,
  EmoteId,
  EyeStyle,
  FoodThemeId,
  MouthStyle,
  PlayerSave,
  PotionType,
  WormPattern,
} from '../game/types';
import {
  CloseOrangeButton,
  CoinIcon,
  PotionBadgeIcon,
  PotionBottleSvg,
  WormPreviewCanvas,
} from './Icons';

interface WorkshopModalProps {
  save: PlayerSave;
  onClose: () => void;
  onOpenCoinsShop: () => void;
  onSelectSkin: (skinId: string) => void;
  onBuySkin: (skinId: string) => void;
  onUpgradeSkin: (skinId: string) => void;
  onToggleFavorite: (skinId: string) => void;
  onUpgradePotion: (type: PotionType) => void;
  onUpdateCustom: (patch: Partial<CustomAppearance>) => void;
  onUnlockCustomItems: (keys: string[], totalCost: number, onSuccessPatch?: {
    custom?: Partial<CustomAppearance>;
    selectSkinId?: string;
    arenaTheme?: ArenaThemeId;
    foodTheme?: FoodThemeId;
    emote?: EmoteId;
    label?: string;
  }) => boolean;
  onUpdateArenaTheme: (theme: ArenaThemeId) => void;
  onUpdateFoodTheme: (theme: FoodThemeId) => void;
  onUpdateEmote: (emote: EmoteId) => void;
}

type WorkshopTab = 'shop' | 'my' | 'upgrades' | 'decor';

function DecorLivePreview({
  save,
  arenaTheme,
  foodTheme,
  emote,
}: {
  save: PlayerSave;
  arenaTheme: ArenaThemeId;
  foodTheme: FoodThemeId;
  emote: EmoteId;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tile = getFloorPatternTile(arenaTheme);
    const pat = ctx.createPattern(tile, 'repeat');
    const sprites = getSprites();
    const foods = sprites.foods[foodTheme];
    const baseSkin = getSkinById(save.selectedSkinId);
    const effSkin =
      baseSkin.id === 'mony'
        ? {
            ...baseSkin,
            primary: save.customAppearance.color,
            secondary: save.customAppearance.secondary,
            pattern: save.customAppearance.pattern,
            eyeStyle: save.customAppearance.eyeStyle,
            mouthStyle: save.customAppearance.mouthStyle,
          }
        : baseSkin;
    const stamps = getWormSegmentStamps(
      `${effSkin.id}_${effSkin.primary}_${effSkin.secondary}_${effSkin.pattern}`,
      effSkin.primary,
      effSkin.secondary,
      effSkin.accent,
      effSkin.pattern
    );

    const foodPts = [
      { x: 0.22, y: 0.26, i: 0 },
      { x: 0.45, y: 0.22, i: 1 },
      { x: 0.72, y: 0.3, i: 2 },
      { x: 0.18, y: 0.68, i: 3 },
      { x: 0.56, y: 0.62, i: 4 },
      { x: 0.82, y: 0.72, i: 5 },
      { x: 0.35, y: 0.78, i: 6 },
      { x: 0.65, y: 0.44, i: 7 },
    ];

    let raf = 0;
    const start = performance.now();
    const draw = (ts: number) => {
      const t = (ts - start) / 1000;
      const w = canvas.width;
      const h = canvas.height;
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, w, h);
      }

      foodPts.forEach((fp) => {
        const img = foods[fp.i % foods.length];
        const s = 34 + Math.sin(t * 3 + fp.i) * 2;
        ctx.drawImage(img, fp.x * w - s / 2, fp.y * h - s / 2, s, s);
      });

      // Orbiting smooth demo worm
      const r = 17;
      const d = r * 2.46;
      const segs = 12;
      for (let i = segs - 1; i >= 0; i--) {
        const ang = t * 1.15 - i * 0.12;
        const x = w * 0.5 + Math.cos(ang) * (w * 0.26);
        const y = h * 0.52 + Math.sin(ang * 1.4) * (h * 0.22);
        ctx.drawImage(stamps[i & 3], x - d / 2, y - d / 2, d, d);
      }
      const hAng = t * 1.15;
      const hx = w * 0.5 + Math.cos(hAng) * (w * 0.26);
      const hy = h * 0.52 + Math.sin(hAng * 1.4) * (h * 0.22);
      const nx = -Math.sin(hAng) * (w * 0.26);
      const ny = Math.cos(hAng * 1.4) * 1.4 * (h * 0.22);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(Math.atan2(ny, nx));
      drawWormFace(ctx, r, effSkin.eyeStyle, effSkin.mouthStyle, effSkin.accent, effSkin.headAccessory, 0, 0);
      ctx.restore();

      if (emote !== 'none') {
        const em = EMOTES.find((e) => e.id === emote);
        if (em) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(hx - 18, hy - 50, 36, 30, 10);
          ctx.fill();
          ctx.font = '19px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(em.emoji, hx, hy - 34);
        }
      }

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [arenaTheme, foodTheme, emote, save.selectedSkinId, save.customAppearance]);

  return <canvas ref={ref} width={520} height={300} className="w-full h-full object-cover block rounded-lg border-2 border-black/30" />;
}

export function WorkshopModal({
  save,
  onClose,
  onOpenCoinsShop,
  onSelectSkin,
  onBuySkin,
  onUpgradeSkin,
  onToggleFavorite,
  onUpgradePotion,
  onUpdateCustom,
  onUnlockCustomItems,
  onUpdateArenaTheme,
  onUpdateFoodTheme,
  onUpdateEmote,
}: WorkshopModalProps) {
  const lang = save.settings.language;
  const [tab, setTab] = useState<WorkshopTab>('shop');
  const [focusedSkinId, setFocusedSkinId] = useState<string>(save.selectedSkinId);
  const [upgradeSub, setUpgradeSub] = useState<
    'potions' | 'presets' | 'paint' | 'eyes' | 'mouth' | 'hat' | 'trail'
  >('potions');
  const [decorSub, setDecorSub] = useState<'bg' | 'food' | 'emote'>('bg');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [shopFilter, setShopFilter] = useState<'all' | 'premium' | 'affordable' | 'epic'>('all');
  const [hintMsg, setHintMsg] = useState<string | null>(null);
  const [upgradeFlash, setUpgradeFlash] = useState(false);

  // Try-before-you-buy preview draft for locked custom items
  const [previewCustom, setPreviewCustom] = useState<Partial<CustomAppearance> | null>(null);
  const [pendingBuy, setPendingBuy] = useState<{
    keys: string[];
    cost: number;
    label: string;
    custom?: Partial<CustomAppearance>;
    selectSkinId?: string;
    arenaTheme?: ArenaThemeId;
    foodTheme?: FoodThemeId;
    emote?: EmoteId;
  } | null>(null);

  const unlockedSet = new Set(save.unlockedCustomItems || []);
  const isItemUnlocked = (category: CustomItemCategory, id: string): boolean => {
    return getCustomItemCost(category, id) === 0 || unlockedSet.has(customItemKey(category, id));
  };

  const effectiveCustom: CustomAppearance = previewCustom
    ? { ...save.customAppearance, ...previewCustom }
    : save.customAppearance;

  const effectiveArenaTheme = pendingBuy?.arenaTheme ?? save.arenaTheme;
  const effectiveFoodTheme = pendingBuy?.foodTheme ?? save.foodTheme;
  const effectiveEmote = pendingBuy?.emote ?? save.emote;

  const clearPreview = () => {
    setPreviewCustom(null);
    setPendingBuy(null);
  };

  const showHint = (msg: string) => {
    setHintMsg(msg);
    window.setTimeout(() => setHintMsg((prev) => (prev === msg ? null : prev)), 2000);
  };

  const handleSelectOrBuyCustom = (
    category: CustomItemCategory,
    id: string,
    label: string,
    applyPatch: {
      custom?: Partial<CustomAppearance>;
      selectSkinId?: string;
      arenaTheme?: ArenaThemeId;
      foodTheme?: FoodThemeId;
      emote?: EmoteId;
    }
  ) => {
    const key = customItemKey(category, id);
    if (isItemUnlocked(category, id)) {
      clearPreview();
      if (applyPatch.selectSkinId) {
        onSelectSkin(applyPatch.selectSkinId);
        setFocusedSkinId(applyPatch.selectSkinId);
      }
      if (applyPatch.custom) onUpdateCustom(applyPatch.custom);
      if (applyPatch.arenaTheme) onUpdateArenaTheme(applyPatch.arenaTheme);
      if (applyPatch.foodTheme) onUpdateFoodTheme(applyPatch.foodTheme);
      if (applyPatch.emote) onUpdateEmote(applyPatch.emote);
      return;
    }

    const cost = getCustomItemCost(category, id);
    // If already previewing this exact locked item, second tap buys & equips immediately
    if (pendingBuy && pendingBuy.keys.length === 1 && pendingBuy.keys[0] === key) {
      if (save.coins < cost) {
        showHint(`Need ${(cost - save.coins).toLocaleString()} more coins to unlock ${label}`);
        return;
      }
      const ok = onUnlockCustomItems([key], cost, { ...applyPatch, label });
      if (ok) {
        if (applyPatch.selectSkinId) setFocusedSkinId(applyPatch.selectSkinId);
        clearPreview();
        setUpgradeFlash(true);
        window.setTimeout(() => setUpgradeFlash(false), 450);
      }
      return;
    }

    // First tap on a locked item: live preview on pedestal + show 1-time unlock confirmation bar
    if (applyPatch.selectSkinId) setFocusedSkinId(applyPatch.selectSkinId);
    setPreviewCustom(applyPatch.custom || null);
    setPendingBuy({
      keys: [key],
      cost,
      label,
      ...applyPatch,
    });
  };

  const triggerUpgrade = (skinId: string) => {
    onUpgradeSkin(skinId);
    setUpgradeFlash(true);
    window.setTimeout(() => setUpgradeFlash(false), 520);
  };

  const focusedSkin = getSkinById(focusedSkinId);
  const isOwned = save.ownedSkinIds.includes(focusedSkin.id);
  const isSelected = save.selectedSkinId === focusedSkin.id;
  const isFav = save.favoriteSkinIds.includes(focusedSkin.id);
  const meetsLevel = save.level >= focusedSkin.requiredLevel;
  const canAfford = save.coins >= focusedSkin.price;
  const focusedSkinLv = Math.max(1, save.skinLevels[focusedSkin.id] || 1);
  const focusedBonuses = getSkinBonuses(focusedSkinLv);
  const nextUpgradeCost = getSkinUpgradeCost(focusedSkin.rarity, focusedSkinLv);
  const canUpgradeFocused =
    isOwned && focusedSkinLv < MAX_SKIN_LEVEL && save.coins >= nextUpgradeCost;

  const mySkins = WORM_SKINS.filter(
    (s) => save.ownedSkinIds.includes(s.id) && (!onlyFavs || save.favoriteSkinIds.includes(s.id))
  );

  const shopSkins = WORM_SKINS.filter((s) => {
    if (s.id === 'mony') return false;
    if (shopFilter === 'premium') return Boolean(s.isPremium);
    if (shopFilter === 'affordable') return save.coins >= s.price && save.level >= s.requiredLevel;
    if (shopFilter === 'epic')
      return s.rarity === 'Epic' || s.rarity === 'Legendary' || s.rarity === 'Mythical';
    return true;
  });

  return (
    <div className="wz-modal-pop absolute inset-0 z-40 flex flex-col bg-[#1b2c82]">
      {/* Header matching screenshots 3, 13, 14, 16, 17, 18 */}
      <div className="wz-header-bg px-3 sm:px-6 pt-2.5 flex flex-col shrink-0">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#ffe838] wz-text-stroke">
            {tr(lang, 'workshop')}
          </h1>
          <div className="flex items-center gap-2">
            <div className="flex items-center">
              <div className="relative flex items-center justify-end bg-[#0a1438] border border-white/15 rounded-l-lg pl-7 pr-3 h-8 min-w-[90px]">
                <CoinIcon size={28} className="absolute -left-2" />
                <span className="text-sm font-black tabular-nums">{save.coins.toLocaleString()}</span>
              </div>
              <button
                type="button"
                onClick={onOpenCoinsShop}
                className="wz-btn-blue w-8 h-8 rounded-lg flex items-center justify-center font-black text-lg cursor-pointer"
              >
                +
              </button>
            </div>
            <CloseOrangeButton onClick={onClose} />
          </div>
        </div>

        {/* Folder tabs */}
        <div className="flex items-end gap-1.5 overflow-x-auto">
          {[
            { id: 'shop' as const, icon: '🛒', label: tr(lang, 'wormsShop') },
            { id: 'my' as const, icon: '🃏', label: tr(lang, 'myWorms') },
            { id: 'upgrades' as const, icon: '⬆️', label: tr(lang, 'wormUpgrades') },
            { id: 'decor' as const, icon: '🎨', label: tr(lang, 'arenaDecor') },
          ].map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  clearPreview();
                  setTab(t.id);
                }}
                className={`px-3 sm:px-5 h-10 sm:h-11 rounded-t-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'wz-tab-active' : 'wz-tab-inactive'
                }`}
              >
                <span aria-hidden="true">{t.icon}</span>
                {active && <span>{t.label}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Body */}
      <div className="flex-1 wz-diamond-bg border-t-4 border-[#5d98f2] overflow-hidden flex">
        {(tab === 'shop' || tab === 'my' || tab === 'upgrades') && (
          <>
            {/* Far left filter/sub-tab column */}
            <div className="w-13 sm:w-16 py-3 flex flex-col items-center gap-2 bg-[#1c3f99]/45 border-r border-white/10 shrink-0">
              {tab === 'my' && (
                <>
                  <button
                    type="button"
                    onClick={() => setOnlyFavs((v) => !v)}
                    title="Favorites"
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg cursor-pointer ${
                      onlyFavs ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    ❤️
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyFavs(false)}
                    title="All"
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg cursor-pointer ${
                      !onlyFavs ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    ∞
                  </button>
                </>
              )}
              {tab === 'upgrades' && (
                <>
                  {[
                    { id: 'potions' as const, icon: '⚡', title: 'Potion Upgrades' },
                    { id: 'presets' as const, icon: '🎭', title: 'Pro Style Combos' },
                    { id: 'paint' as const, icon: '🖌️', title: 'Custom Paint & Patterns' },
                    { id: 'hat' as const, icon: '👑', title: 'Head Accessories' },
                    { id: 'trail' as const, icon: '✨', title: 'Trail FX & Aura' },
                    { id: 'eyes' as const, icon: '👀', title: 'Custom Eyes' },
                    { id: 'mouth' as const, icon: '👄', title: 'Custom Mouth' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        clearPreview();
                        setUpgradeSub(st.id);
                      }}
                      title={st.title}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-base sm:text-lg cursor-pointer shrink-0 ${
                        upgradeSub === st.id ? 'wz-btn-orange' : 'wz-btn-blue'
                      }`}
                    >
                      {st.icon}
                    </button>
                  ))}
                </>
              )}
              {tab === 'shop' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShopFilter('all')}
                    title="All skins"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-base font-black cursor-pointer ${
                      shopFilter === 'all' ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    ∞
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopFilter('premium')}
                    title="New Premium Skins"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-base cursor-pointer ${
                      shopFilter === 'premium' ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    ✨
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopFilter('affordable')}
                    title="Ready to buy"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center cursor-pointer ${
                      shopFilter === 'affordable' ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    <CoinIcon size={20} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopFilter('epic')}
                    title="Epic & Mythical"
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-base cursor-pointer ${
                      shopFilter === 'epic' ? 'wz-btn-orange' : 'wz-btn-blue'
                    }`}
                  >
                    👑
                  </button>
                </>
              )}
            </div>

            {/* Pedestal Showcase Column - ALWAYS visible matching screenshots 3, 13, 17, 18! */}
            <div
              className="flex w-38 sm:w-52 md:w-60 flex-col items-center justify-between p-2 sm:p-3 relative shrink-0 border-r border-white/15"
              style={{
                background: `linear-gradient(180deg, ${focusedSkin.cardGradient[0]} 0%, ${focusedSkin.cardGradient[1]} 100%)`,
              }}
            >
              <div className="w-full flex flex-col items-center">
                <div className="w-full bg-black/22 border border-white/25 rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                  <span className="font-display text-lg font-bold text-[#ffe838] wz-text-stroke truncate">
                    {focusedSkin.name}
                  </span>
                  {isOwned && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(focusedSkin.id)}
                      className="text-base cursor-pointer"
                      aria-label="Favorite skin"
                    >
                      {isFav ? '❤️' : '🤍'}
                    </button>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="text-[11px] font-extrabold text-white/95">
                    {focusedSkin.rarity}
                  </span>
                  {focusedSkin.isPremium && (
                    <span className="px-1.5 py-0.2 rounded bg-[#ffe838]/25 border border-[#ffe838]/75 text-[9px] font-black text-[#ffe838]">
                      PREMIUM
                    </span>
                  )}
                </div>
                {isOwned && (
                  <div className="mt-0.5 flex items-center gap-0.5 text-[11px] leading-none">
                    {Array.from({ length: MAX_SKIN_LEVEL }).map((_, idx) => (
                      <span
                        key={idx}
                        className={
                          idx < focusedSkinLv ? 'text-[#ffe838] drop-shadow' : 'text-white/25'
                        }
                      >
                        ★
                      </span>
                    ))}
                    <span className="ml-1 text-[10px] font-black text-white/90">
                      Lv.{focusedSkinLv}
                    </span>
                  </div>
                )}
                {focusedSkin.ability && (
                  <div
                    className="mt-1 w-full rounded-lg bg-[#091638]/75 border border-[#7cf3ff]/60 px-2 py-1 text-center shadow"
                    title={`${focusedSkin.ability.name}: ${focusedSkin.ability.desc}`}
                  >
                    <div className="text-[9.5px] sm:text-[10.5px] font-black text-[#7cf3ff] leading-tight truncate">
                      {focusedSkin.ability.icon} {focusedSkin.ability.name}
                    </div>
                    <div className="text-[8.5px] sm:text-[9.5px] font-bold text-white/90 leading-tight truncate">
                      {focusedSkin.ability.desc}
                    </div>
                  </div>
                )}
              </div>

              {/* Passive perk badges on left of pedestal */}
              {focusedSkin.perks.length > 0 && (
                <div className="absolute left-2 top-22 flex flex-col gap-1">
                  {focusedSkin.perks.map((p) => (
                    <div
                      key={p}
                      title={`+${3 + focusedBonuses.perkExtraSec}s ${POTION_INFO[p].name} duration`}
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#102552]/80 border border-[#ffd84d] flex items-center justify-center"
                    >
                      <PotionBadgeIcon type={p} size={13} />
                    </div>
                  ))}
                </div>
              )}

              {/* Live worm body on spotlight pedestal */}
              <div
                className={`relative flex flex-col items-center justify-center flex-1 w-full min-h-0 ${
                  upgradeFlash ? 'wz-upgrade-pop' : ''
                }`}
              >
                {focusedBonuses.hasAura && isOwned && (
                  <div
                    className="absolute w-28 h-28 rounded-full opacity-40 blur-xl pointer-events-none wz-pulse-glow"
                    style={{ background: focusedSkin.accent || '#ffe838' }}
                  />
                )}
                {previewCustom && (
                  <span className="absolute top-0 right-0 z-10 px-1.5 py-0.5 rounded bg-[#091638]/90 border border-[#ffe838]/75 text-[8.5px] font-black text-[#ffe838] tracking-wide">
                    PREVIEW
                  </span>
                )}
                <WormPreviewCanvas
                  skin={focusedSkin}
                  custom={effectiveCustom}
                  mode="body"
                  width={160}
                  height={165}
                  className="max-h-[140px] sm:max-h-[170px] w-auto object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.4)]"
                />
                <div className="w-28 sm:w-36 h-5 sm:h-6 -mt-3 rounded-full bg-gradient-to-b from-white/45 to-white/15 border-2 border-white/40" />
              </div>

              {/* Compact Skin Upgrade Stats + Upgrade Button */}
              <div className="w-full flex flex-col items-center gap-1">
                {isOwned && (
                  <div className="w-full rounded-lg bg-black/28 border border-white/15 px-2 py-1 text-[9.5px] font-extrabold text-white/95 grid grid-cols-2 gap-x-1.5 gap-y-0.5 tabular-nums">
                    <span>Mass +{focusedBonuses.bonusStartMass}</span>
                    <span>Turn +{focusedBonuses.turnBoostPct}%</span>
                    <span>Score +{focusedBonuses.scoreBonusPct}%</span>
                    <span className={focusedBonuses.hasAura ? 'text-[#ffe838]' : 'text-white/50'}>
                      {focusedBonuses.hasAura ? '✦ Aura ON' : 'Aura Lv.3'}
                    </span>
                  </div>
                )}

                {!isOwned && !meetsLevel && (
                  <span className="text-[11px] font-black text-[#ff9fa8] wz-text-stroke">
                    Required level: {focusedSkin.requiredLevel}
                  </span>
                )}

                {isOwned && focusedSkinLv < MAX_SKIN_LEVEL && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!canUpgradeFocused) {
                        showHint(
                          `Need ${(nextUpgradeCost - save.coins).toLocaleString()} more coins to upgrade`
                        );
                        return;
                      }
                      triggerUpgrade(focusedSkin.id);
                    }}
                    className={`w-full h-8 rounded-lg text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer ${
                      canUpgradeFocused ? 'wz-btn-orange text-white' : 'wz-btn-gray text-white/85'
                    }`}
                  >
                    <span>⬆ Lv.{focusedSkinLv + 1}</span>
                    <CoinIcon size={13} />
                    <span className="tabular-nums">{nextUpgradeCost.toLocaleString()}</span>
                  </button>
                )}

                {isSelected ? (
                  <div className="w-full h-8 sm:h-9 rounded-xl bg-black/25 border border-white/30 flex items-center justify-center gap-1.5 font-extrabold text-[#ffe838] text-xs sm:text-sm">
                    <span>✓</span> {tr(lang, 'selected')}
                  </div>
                ) : isOwned ? (
                  <button
                    type="button"
                    onClick={() => onSelectSkin(focusedSkin.id)}
                    className="wz-btn-green w-full h-8 sm:h-9 rounded-xl font-extrabold text-xs sm:text-sm text-white wz-text-stroke cursor-pointer"
                  >
                    {tr(lang, 'use')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!meetsLevel || !canAfford}
                    onClick={() => onBuySkin(focusedSkin.id)}
                    className={`w-full h-9 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer ${
                      meetsLevel && canAfford
                        ? 'wz-btn-green text-white'
                        : 'wz-btn-gray text-white/85 cursor-not-allowed'
                    }`}
                  >
                    <CoinIcon size={17} />
                    <span className="tabular-nums">{focusedSkin.price.toLocaleString()}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Grid Pane */}
            <div className="flex-1 p-3 sm:p-4 overflow-y-auto wz-scroll">
              {tab === 'shop' && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {shopSkins.map((s) => {
                    const owned = save.ownedSkinIds.includes(s.id);
                    const selected = save.selectedSkinId === s.id;
                    const focused = focusedSkinId === s.id;
                    const unlockedLvl = save.level >= s.requiredLevel;
                    const affordable = save.coins >= s.price;
                    return (
                      <div
                        key={s.id}
                        onClick={() => setFocusedSkinId(s.id)}
                        className={`relative rounded-2xl p-2.5 flex flex-col items-center justify-between cursor-pointer transition-transform hover:scale-[1.02] active:scale-97 overflow-hidden ${
                          focused ? 'ring-3 ring-[#5eff42]' : ''
                        } ${s.isPremium || s.rarity === 'Mythical' ? 'wz-shimmer' : ''}`}
                        style={{
                          background: `linear-gradient(180deg, ${s.cardGradient[0]} 0%, ${s.cardGradient[1]} 100%)`,
                          border: `2.5px solid ${s.borderColor}`,
                        }}
                      >
                        <div className="w-full flex items-center justify-between gap-1 text-xs font-extrabold text-[#ffe838] wz-text-stroke">
                          <span className="truncate">{s.name}</span>
                          {owned ? (
                            <span className="text-[9px] text-[#ffe838] bg-black/35 px-1 rounded shrink-0">
                              Lv.{save.skinLevels[s.id] || 1}
                            </span>
                          ) : s.isPremium ? (
                            <span className="text-[8.5px] text-[#fff394] bg-black/35 px-1 rounded shrink-0">
                              ★ NEW
                            </span>
                          ) : !unlockedLvl ? (
                            <span className="text-[10px] text-white/85 shrink-0">Lv.{s.requiredLevel}</span>
                          ) : null}
                        </div>
                        <WormPreviewCanvas skin={s} mode="face" width={82} height={82} className="my-1" />
                        {selected ? (
                          <div className="text-xs font-black text-[#6bff52] wz-text-stroke">✓ {tr(lang, 'selected')}</div>
                        ) : owned ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSkin(s.id);
                            }}
                            className="wz-btn-green w-full h-8 rounded-lg text-xs font-black text-white cursor-pointer"
                          >
                            {tr(lang, 'use')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusedSkinId(s.id);
                              if (!unlockedLvl) {
                                showHint(`Reach Level ${s.requiredLevel} to unlock ${s.name}`);
                              } else if (!affordable) {
                                showHint(`Need ${(s.price - save.coins).toLocaleString()} more coins`);
                              } else {
                                onBuySkin(s.id);
                              }
                            }}
                            className={`w-full h-7 sm:h-8 rounded-lg text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 cursor-pointer ${
                              unlockedLvl && affordable ? 'wz-btn-green text-white' : 'wz-btn-gray text-white/90'
                            }`}
                          >
                            <CoinIcon size={14} />
                            <span className="tabular-nums">{s.price.toLocaleString()}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {tab === 'my' && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {mySkins.map((s) => {
                    const selected = save.selectedSkinId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setFocusedSkinId(s.id);
                          onSelectSkin(s.id);
                        }}
                        className={`relative rounded-2xl p-3 flex flex-col items-center cursor-pointer ${
                          selected ? 'ring-3 ring-[#5eff42]' : ''
                        }`}
                        style={{
                          background: `linear-gradient(180deg, ${s.cardGradient[0]} 0%, ${s.cardGradient[1]} 100%)`,
                          border: `2.5px solid ${s.borderColor}`,
                        }}
                      >
                        <div className="w-full flex items-center justify-between text-xs font-extrabold text-[#ffe838] wz-text-stroke">
                          <span className="truncate">{s.name}</span>
                          {save.favoriteSkinIds.includes(s.id) && <span>❤️</span>}
                        </div>
                        <WormPreviewCanvas
                          skin={s}
                          custom={save.customAppearance}
                          mode="face"
                          width={86}
                          height={86}
                          className="my-1"
                        />
                        {selected && (
                          <span className="text-lg font-black text-[#5eff42] wz-text-stroke -mb-1">✓</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'potions' && (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 max-w-3xl">
                  {POTION_LIST.map((type) => {
                    const info = POTION_INFO[type];
                    const lvl = save.potionLevels[type] || 0;
                    const maxLvl = 7;
                    const currentSec = info.baseSec + lvl * 2;
                    const cost = info.upgradeCostBase * (lvl + 1);
                    const canBuy = lvl < maxLvl && save.coins >= cost;
                    return (
                      <div
                        key={type}
                        className="rounded-xl bg-gradient-to-b from-[#9dc5ff]/45 to-[#4f7fd6]/55 border-2 border-[#b9d7ff] p-2.5 flex gap-2"
                      >
                        {/* Vertical level meter (matches screenshot 13!) */}
                        <div className="w-7 flex flex-col items-center justify-between bg-[#152d63]/75 rounded-lg py-1 border border-white/25 shrink-0">
                          <span className="text-[10px] font-black text-white tabular-nums">{currentSec}s</span>
                          <div className="w-2.5 flex-1 my-1 bg-black/40 rounded-full overflow-hidden flex flex-col justify-end">
                            <div
                              className="w-full bg-gradient-to-t from-[#28c920] to-[#98ff4f]"
                              style={{ height: `${(lvl / maxLvl) * 100}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-black text-[#6bff52]">
                            {lvl >= maxLvl ? 'MAX' : '+2s'}
                          </span>
                        </div>

                        <div className="flex-1 flex flex-col items-center justify-between min-w-0">
                          <span className="text-xs sm:text-sm font-extrabold text-white wz-text-stroke truncate">
                            {info.name}
                          </span>
                          <div className="relative my-1">
                            <PotionBottleSvg type={type} size={62} />
                            <div className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-[#102552] border border-[#ffd84d] flex items-center justify-center">
                              <PotionBadgeIcon type={type} size={13} />
                            </div>
                          </div>
                          <div className="w-full flex items-center gap-1">
                            <div className="flex-1 h-7 rounded-md bg-black/25 flex items-center justify-center gap-1 text-xs font-black tabular-nums">
                              {lvl >= maxLvl ? (
                                <span className="text-[#ffe838]">MAX</span>
                              ) : (
                                <>
                                  <CoinIcon size={14} />
                                  <span>{cost}</span>
                                </>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() => onUpgradePotion(type)}
                              className={`w-7 h-7 rounded-md font-black text-base flex items-center justify-center cursor-pointer ${
                                canBuy ? 'wz-btn-blue text-white' : 'wz-btn-gray text-white/60 cursor-not-allowed'
                              }`}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'presets' && (
                <div className="space-y-3 max-w-2xl pb-12">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-[#ffe838]/35 px-3 py-2">
                    <div>
                      <div className="text-xs font-black text-[#ffe838]">
                        Pro Style Combos · Buy Once, Free Forever!
                      </div>
                      <div className="text-[10.5px] font-bold text-white/80">
                        You only pay for pieces you haven&apos;t unlocked yet. Already-owned pieces are FREE.
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {CUSTOM_STYLE_PRESETS.map((preset) => {
                      const items: Array<{ cat: CustomItemCategory; id: string }> = [
                        { cat: 'color', id: preset.color },
                        { cat: 'secondary', id: preset.secondary },
                        { cat: 'pattern', id: preset.pattern },
                        { cat: 'eye', id: preset.eyeStyle },
                        { cat: 'mouth', id: preset.mouthStyle },
                        { cat: 'hat', id: preset.accessory },
                        { cat: 'trail', id: preset.trailStyle },
                      ];
                      const missingKeys: string[] = [];
                      let missingCost = 0;
                      for (const it of items) {
                        if (!isItemUnlocked(it.cat, it.id)) {
                          const k = customItemKey(it.cat, it.id);
                          if (!missingKeys.includes(k)) {
                            missingKeys.push(k);
                            missingCost += getCustomItemCost(it.cat, it.id);
                          }
                        }
                      }
                      const discountedCost =
                        missingKeys.length >= 3 ? Math.round(missingCost * 0.8) : missingCost;
                      const isEquipped =
                        save.selectedSkinId === 'mony' &&
                        save.customAppearance.color === preset.color &&
                        save.customAppearance.secondary === preset.secondary &&
                        save.customAppearance.pattern === preset.pattern &&
                        save.customAppearance.eyeStyle === preset.eyeStyle &&
                        save.customAppearance.mouthStyle === preset.mouthStyle &&
                        save.customAppearance.accessory === preset.accessory &&
                        save.customAppearance.trailStyle === preset.trailStyle;

                      const presetPatch: Partial<CustomAppearance> = {
                        color: preset.color,
                        secondary: preset.secondary,
                        pattern: preset.pattern,
                        eyeStyle: preset.eyeStyle,
                        mouthStyle: preset.mouthStyle,
                        accessory: preset.accessory,
                        trailStyle: preset.trailStyle,
                      };
                      const monyBase = getSkinById('mony');

                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setFocusedSkinId('mony');
                            if (missingKeys.length === 0) {
                              clearPreview();
                              onSelectSkin('mony');
                              onUpdateCustom(presetPatch);
                              return;
                            }
                            setPreviewCustom(presetPatch);
                            setPendingBuy({
                              keys: missingKeys,
                              cost: discountedCost,
                              label: `${preset.name} Combo`,
                              selectSkinId: 'mony',
                              custom: presetPatch,
                            });
                          }}
                          className={`rounded-2xl p-2.5 flex flex-col items-center gap-1.5 border-2 cursor-pointer transition-transform active:scale-96 ${
                            isEquipped
                              ? 'bg-[#1c4b8f] border-[#5eff42] ring-2 ring-[#5eff42]'
                              : 'bg-[#132c68]/85 border-white/25 hover:border-[#ffe838]/70'
                          }`}
                        >
                          <div className="w-full flex items-center justify-between text-[11px] font-black text-white">
                            <span className="truncate">
                              {preset.emoji} {preset.name}
                            </span>
                            {missingKeys.length >= 3 && (
                              <span className="text-[8.5px] px-1 rounded bg-[#ff5c6c] text-white shrink-0">
                                -20%
                              </span>
                            )}
                          </div>
                          <WormPreviewCanvas
                            skin={monyBase}
                            custom={{ ...save.customAppearance, ...presetPatch }}
                            mode="face"
                            width={68}
                            height={68}
                          />
                          <div className="w-full h-6 rounded-lg bg-black/35 flex items-center justify-center gap-1 text-[10px] font-black">
                            {isEquipped ? (
                              <span className="text-[#5eff42]">✓ EQUIPPED</span>
                            ) : missingKeys.length === 0 ? (
                              <span className="text-[#7cf3ff]">FREE · EQUIP</span>
                            ) : (
                              <>
                                <CoinIcon size={12} />
                                <span className="text-[#ffe838] tabular-nums">{discountedCost}</span>
                                <span className="text-[8.5px] text-white/60">
                                  ({missingKeys.length} new)
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'paint' && (
                <div className="space-y-4 max-w-2xl pb-12">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-white/20 px-3 py-2">
                    <p className="text-[11px] font-bold text-white/90">
                      <span className="text-[#ffe838] font-black">1-Time Unlock:</span> Pay once to unlock any color or pattern forever — switching owned styles is always <span className="text-[#5eff42] font-black">FREE</span>!
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const c1 = save.customAppearance.color;
                        const c2 = save.customAppearance.secondary;
                        if (isItemUnlocked('color', c2) && isItemUnlocked('secondary', c1)) {
                          clearPreview();
                          onSelectSkin('mony');
                          setFocusedSkinId('mony');
                          onUpdateCustom({ color: c2, secondary: c1 });
                        } else {
                          const keys: string[] = [];
                          let cost = 0;
                          if (!isItemUnlocked('color', c2)) {
                            keys.push(customItemKey('color', c2));
                            cost += getCustomItemCost('color', c2);
                          }
                          if (!isItemUnlocked('secondary', c1)) {
                            keys.push(customItemKey('secondary', c1));
                            cost += getCustomItemCost('secondary', c1);
                          }
                          setFocusedSkinId('mony');
                          setPreviewCustom({ color: c2, secondary: c1 });
                          setPendingBuy({
                            keys,
                            cost,
                            label: 'Swap Colors',
                            selectSkinId: 'mony',
                            custom: { color: c2, secondary: c1 },
                          });
                        }
                      }}
                      className="wz-btn-blue px-2.5 py-1 rounded-lg text-[10px] font-black text-white cursor-pointer shrink-0"
                    >
                      ⇄ Swap
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-extrabold text-[#ffe838]">Primary Color</span>
                      <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums">
                        {CUSTOM_COLORS.filter((c) => isItemUnlocked('color', c)).length}/{CUSTOM_COLORS.length} owned
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {CUSTOM_COLORS.map((col) => {
                        const owned = isItemUnlocked('color', col);
                        const cost = getCustomItemCost('color', col);
                        const active = effectiveCustom.color === col;
                        return (
                          <button
                            key={col}
                            type="button"
                            title={owned ? 'Owned (Free)' : `Unlock once for ${cost} coins`}
                            onClick={() =>
                              handleSelectOrBuyCustom('color', col, 'Primary Color', {
                                selectSkinId: 'mony',
                                custom: { color: col },
                              })
                            }
                            className={`relative w-10 h-10 rounded-full border-2 cursor-pointer transition-transform active:scale-92 ${
                              active ? 'border-[#5eff42] scale-110 ring-2 ring-[#5eff42]/60' : 'border-white/70'
                            }`}
                            style={{ backgroundColor: col }}
                          >
                            {!owned && (
                              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1 rounded bg-[#07112b]/95 border border-[#ffe838]/75 text-[8px] font-black text-[#ffe838] leading-tight whitespace-nowrap tabular-nums">
                                {cost}
                              </span>
                            )}
                            {owned && save.customAppearance.color === col && (
                              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#35d929] text-[9px] font-black text-white flex items-center justify-center shadow">
                                ✓
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-extrabold text-[#ffe838]">Secondary Color</span>
                      <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums">
                        {CUSTOM_COLORS.filter((c) => isItemUnlocked('secondary', c)).length}/{CUSTOM_COLORS.length} owned
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {CUSTOM_COLORS.map((col) => {
                        const owned = isItemUnlocked('secondary', col);
                        const cost = getCustomItemCost('secondary', col);
                        const active = effectiveCustom.secondary === col;
                        return (
                          <button
                            key={col}
                            type="button"
                            title={owned ? 'Owned (Free)' : `Unlock once for ${cost} coins`}
                            onClick={() =>
                              handleSelectOrBuyCustom('secondary', col, 'Secondary Color', {
                                selectSkinId: 'mony',
                                custom: { secondary: col },
                              })
                            }
                            className={`relative w-9 h-9 rounded-full border-2 cursor-pointer transition-transform active:scale-92 ${
                              active ? 'border-[#5eff42] scale-110 ring-2 ring-[#5eff42]/60' : 'border-white/60'
                            }`}
                            style={{ backgroundColor: col }}
                          >
                            {!owned && (
                              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1 rounded bg-[#07112b]/95 border border-[#ffe838]/75 text-[7.5px] font-black text-[#ffe838] leading-tight whitespace-nowrap tabular-nums">
                                {cost}
                              </span>
                            )}
                            {owned && save.customAppearance.secondary === col && (
                              <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#35d929] text-[8px] font-black text-white flex items-center justify-center shadow">
                                ✓
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-extrabold text-[#ffe838]">Body Pattern</span>
                      <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums">
                        {(
                          ['solid', 'rings', 'stripe', 'zigzag', 'spots', 'scales', 'armor', 'patchwork', 'festive', 'rainbow'] as WormPattern[]
                        ).filter((p) => isItemUnlocked('pattern', p)).length}/10 owned
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {(
                        [
                          'solid',
                          'rings',
                          'stripe',
                          'zigzag',
                          'spots',
                          'scales',
                          'armor',
                          'patchwork',
                          'festive',
                          'rainbow',
                        ] as WormPattern[]
                      ).map((pat) => {
                        const owned = isItemUnlocked('pattern', pat);
                        const cost = getCustomItemCost('pattern', pat);
                        const active = effectiveCustom.pattern === pat;
                        const equipped = save.customAppearance.pattern === pat;
                        return (
                          <button
                            key={pat}
                            type="button"
                            onClick={() =>
                              handleSelectOrBuyCustom('pattern', pat, `${pat} pattern`, {
                                selectSkinId: 'mony',
                                custom: { pattern: pat },
                              })
                            }
                            className={`px-2.5 py-2 rounded-xl text-xs font-extrabold capitalize cursor-pointer flex flex-col items-center gap-0.5 transition-transform active:scale-95 ${
                              active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue'
                            }`}
                          >
                            <span>{pat}</span>
                            <span className="text-[9px] font-black flex items-center gap-0.5 tabular-nums">
                              {equipped ? (
                                <span className="text-[#ffe838]">✓ ACTIVE</span>
                              ) : owned ? (
                                <span className="text-[#9fffa0]">FREE</span>
                              ) : (
                                <>
                                  <CoinIcon size={10} />
                                  <span className="text-[#ffe838]">{cost}</span>
                                </>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'hat' && (
                <div className="space-y-3 max-w-2xl pb-12">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-white/20 px-3 py-2">
                    <p className="text-[11px] font-bold text-white/90">
                      Equip on <span className="text-[#ffe838]">any owned worm skin</span>! Unlock once, switch free forever.
                    </p>
                    <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums shrink-0">
                      {HEAD_ACCESSORIES.filter((a) => isItemUnlocked('hat', a.id)).length}/{HEAD_ACCESSORIES.length} owned
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {HEAD_ACCESSORIES.map((acc) => {
                      const owned = isItemUnlocked('hat', acc.id);
                      const cost = getCustomItemCost('hat', acc.id);
                      const active = (effectiveCustom.accessory || 'none') === acc.id;
                      const equipped = (save.customAppearance.accessory || 'none') === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() =>
                            handleSelectOrBuyCustom('hat', acc.id, acc.label, {
                              custom: { accessory: acc.id },
                            })
                          }
                          className={`rounded-xl p-2.5 flex flex-col items-center gap-1 cursor-pointer transition-transform active:scale-95 ${
                            active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue'
                          }`}
                        >
                          <span className="text-xl leading-none">{acc.emoji}</span>
                          <span className="text-[11px] font-extrabold text-white">{acc.label}</span>
                          <span className="text-[9px] font-black flex items-center gap-0.5 tabular-nums">
                            {equipped ? (
                              <span className="text-[#ffe838]">✓ ACTIVE</span>
                            ) : owned ? (
                              <span className="text-[#9fffa0]">FREE</span>
                            ) : (
                              <>
                                <CoinIcon size={10} />
                                <span className="text-[#ffe838]">{cost}</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'trail' && (
                <div className="space-y-4 max-w-2xl pb-12">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-white/20 px-3 py-2">
                    <p className="text-[11px] font-bold text-white/90">
                      Glowing movement &amp; boost trail across offline &amp; Online 10P! Buy once, free forever.
                    </p>
                    <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums shrink-0">
                      {TRAIL_STYLES.filter((t) => isItemUnlocked('trail', t.id)).length}/{TRAIL_STYLES.length} owned
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {TRAIL_STYLES.map((ts) => {
                      const owned = isItemUnlocked('trail', ts.id);
                      const cost = getCustomItemCost('trail', ts.id);
                      const active = (effectiveCustom.trailStyle || 'default') === ts.id;
                      const equipped = (save.customAppearance.trailStyle || 'default') === ts.id;
                      return (
                        <button
                          key={ts.id}
                          type="button"
                          onClick={() =>
                            handleSelectOrBuyCustom('trail', ts.id, ts.label, {
                              custom: { trailStyle: ts.id },
                            })
                          }
                          className={`rounded-xl p-2.5 flex items-center gap-2.5 cursor-pointer transition-transform active:scale-95 ${
                            active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue'
                          }`}
                        >
                          <span
                            className="w-8 h-8 rounded-full border-2 border-white/80 shrink-0 shadow"
                            style={{
                              background: `radial-gradient(circle, ${ts.boost} 0%, ${ts.primary} 65%, transparent 100%)`,
                            }}
                          />
                          <div className="min-w-0 text-left">
                            <div className="text-xs font-extrabold text-white truncate">
                              {ts.label}
                            </div>
                            <div className="text-[9px] font-black flex items-center gap-0.5 tabular-nums">
                              {equipped ? (
                                <span className="text-[#ffe838]">✓ ACTIVE</span>
                              ) : owned ? (
                                <span className="text-[#9fffa0]">FREE</span>
                              ) : (
                                <>
                                  <CoinIcon size={10} />
                                  <span className="text-[#ffe838]">{cost}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-black/25 border border-white/15 px-3.5 py-2.5">
                    <div>
                      <div className="text-xs font-extrabold text-[#ffe838]">
                        Upgraded Skin Aura Glow (Lv.3+)
                      </div>
                      <div className="text-[10.5px] text-white/80">
                        Soft glowing halo around upgraded worms in the arena
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCustom({ auraEnabled: !save.customAppearance.auraEnabled })
                      }
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                        save.customAppearance.auraEnabled ? 'wz-btn-green' : 'wz-btn-gray'
                      }`}
                    >
                      {save.customAppearance.auraEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'eyes' && (
                <div className="space-y-3 max-w-2xl pb-12">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-white/20 px-3 py-2">
                    <p className="text-[11px] font-bold text-white/90">
                      Pick your worm&apos;s eye expression — <span className="text-[#ffe838]">1-time unlock</span>, free to switch anytime!
                    </p>
                    <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums shrink-0">
                      {(['classic', 'cute', 'angry', 'cool', 'wide'] as EyeStyle[]).filter((e) =>
                        isItemUnlocked('eye', e)
                      ).length}/5 owned
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {(['classic', 'cute', 'angry', 'cool', 'wide'] as EyeStyle[]).map((eye) => {
                      const owned = isItemUnlocked('eye', eye);
                      const cost = getCustomItemCost('eye', eye);
                      const active = effectiveCustom.eyeStyle === eye;
                      const equipped = save.customAppearance.eyeStyle === eye;
                      return (
                        <button
                          key={eye}
                          type="button"
                          onClick={() =>
                            handleSelectOrBuyCustom('eye', eye, `${eye} eyes`, {
                              selectSkinId: 'mony',
                              custom: { eyeStyle: eye },
                            })
                          }
                          className={`p-3 rounded-2xl flex flex-col items-center gap-1 capitalize cursor-pointer transition-transform active:scale-95 ${
                            active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue'
                          }`}
                        >
                          <WormPreviewCanvas
                            skin={getSkinById('mony')}
                            custom={{ ...effectiveCustom, eyeStyle: eye }}
                            mode="face"
                            width={64}
                            height={64}
                          />
                          <span className="text-xs font-black text-white">{eye} Eyes</span>
                          <span className="text-[9.5px] font-black flex items-center gap-0.5 tabular-nums">
                            {equipped ? (
                              <span className="text-[#ffe838]">✓ ACTIVE</span>
                            ) : owned ? (
                              <span className="text-[#9fffa0]">FREE</span>
                            ) : (
                              <>
                                <CoinIcon size={11} />
                                <span className="text-[#ffe838]">{cost}</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === 'upgrades' && upgradeSub === 'mouth' && (
                <div className="space-y-3 max-w-2xl pb-12">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0c1e52]/75 border border-white/20 px-3 py-2">
                    <p className="text-[11px] font-bold text-white/90">
                      Pick your worm&apos;s mouth expression — <span className="text-[#ffe838]">1-time unlock</span>, free to switch anytime!
                    </p>
                    <span className="text-[10px] font-black text-[#7cf3ff] tabular-nums shrink-0">
                      {(['oval', 'smile', 'tongue', 'fangs', 'grin'] as MouthStyle[]).filter((m) =>
                        isItemUnlocked('mouth', m)
                      ).length}/5 owned
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {(['oval', 'smile', 'tongue', 'fangs', 'grin'] as MouthStyle[]).map((m) => {
                      const owned = isItemUnlocked('mouth', m);
                      const cost = getCustomItemCost('mouth', m);
                      const active = effectiveCustom.mouthStyle === m;
                      const equipped = save.customAppearance.mouthStyle === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            handleSelectOrBuyCustom('mouth', m, `${m} mouth`, {
                              selectSkinId: 'mony',
                              custom: { mouthStyle: m },
                            })
                          }
                          className={`p-3 rounded-2xl flex flex-col items-center gap-1 capitalize cursor-pointer transition-transform active:scale-95 ${
                            active ? 'wz-btn-green ring-2 ring-[#ffe838]' : 'wz-btn-blue'
                          }`}
                        >
                          <WormPreviewCanvas
                            skin={getSkinById('mony')}
                            custom={{ ...effectiveCustom, mouthStyle: m }}
                            mode="face"
                            width={64}
                            height={64}
                          />
                          <span className="text-xs font-black text-white">{m} Mouth</span>
                          <span className="text-[9.5px] font-black flex items-center gap-0.5 tabular-nums">
                            {equipped ? (
                              <span className="text-[#ffe838]">✓ ACTIVE</span>
                            ) : owned ? (
                              <span className="text-[#9fffa0]">FREE</span>
                            ) : (
                              <>
                                <CoinIcon size={11} />
                                <span className="text-[#ffe838]">{cost}</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'decor' && (
          <div className="flex-1 flex overflow-hidden">
            <div className="w-13 sm:w-16 py-3 flex flex-col items-center gap-2 bg-[#1c3f99]/45 border-r border-white/10 shrink-0">
              {[
                { id: 'bg' as const, icon: '🖼️', title: 'Arena Floor' },
                { id: 'food' as const, icon: '🍔', title: 'Food Style' },
                { id: 'emote' as const, icon: '😉', title: 'Emote' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDecorSub(st.id)}
                  title={st.title}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg cursor-pointer ${
                    decorSub === st.id ? 'wz-btn-orange' : 'wz-btn-blue'
                  }`}
                >
                  {st.icon}
                </button>
              ))}
            </div>

            {/* Live animated mini arena preview */}
            <div className="flex-1 p-2 sm:p-3 flex items-center justify-center min-w-0">
              <DecorLivePreview
                save={save}
                arenaTheme={effectiveArenaTheme}
                foodTheme={effectiveFoodTheme}
                emote={effectiveEmote}
              />
            </div>

            {/* Selector column */}
            <div className="w-44 sm:w-56 md:w-64 p-2 sm:p-3 overflow-y-auto wz-scroll border-l border-white/15 shrink-0 flex flex-col justify-between gap-2 pb-14">
              {decorSub === 'bg' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {(Object.keys(ARENA_THEMES) as ArenaThemeId[]).map((id) => {
                    const t = ARENA_THEMES[id];
                    const owned = isItemUnlocked('bg', id);
                    const cost = getCustomItemCost('bg', id);
                    const active = effectiveArenaTheme === id;
                    const equipped = save.arenaTheme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          handleSelectOrBuyCustom('bg', id, t.name, { arenaTheme: id })
                        }
                        className={`relative h-20 rounded-xl border-2 p-2 flex flex-col items-center justify-end text-xs font-extrabold cursor-pointer ${
                          active ? 'border-[#5eff42] ring-2 ring-[#5eff42]' : 'border-white/40'
                        }`}
                        style={{ backgroundColor: t.bg }}
                      >
                        <span className="wz-text-stroke truncate max-w-full">{t.name}</span>
                        <span className="text-[8.5px] font-black bg-black/55 px-1.5 py-0.2 rounded mt-0.5 flex items-center gap-0.5 tabular-nums">
                          {equipped ? (
                            <span className="text-[#5eff42]">✓ ON</span>
                          ) : owned ? (
                            <span className="text-[#9fffa0]">FREE</span>
                          ) : (
                            <>
                              <CoinIcon size={9} />
                              <span className="text-[#ffe838]">{cost}</span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {decorSub === 'food' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {FOOD_THEMES.map((f) => {
                    const owned = isItemUnlocked('food', f.id);
                    const cost = getCustomItemCost('food', f.id);
                    const active = effectiveFoodTheme === f.id;
                    const equipped = save.foodTheme === f.id;
                    const icon = f.id === 'classic' ? '🧀' : f.id === 'candy' ? '🍬' : f.id === 'glow' ? '🔵' : '🍄';
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          handleSelectOrBuyCustom('food', f.id, f.name, { foodTheme: f.id })
                        }
                        className={`rounded-xl border-2 p-2.5 bg-[#3563bd]/70 flex flex-col items-center text-center gap-1 cursor-pointer ${
                          active ? 'border-[#5eff42] ring-2 ring-[#5eff42]' : 'border-white/35'
                        }`}
                      >
                        <span className="text-3xl">{icon}</span>
                        <span className="text-xs font-extrabold">{f.name}</span>
                        <span className="text-[9px] font-black flex items-center gap-0.5 tabular-nums">
                          {equipped ? (
                            <span className="text-[#5eff42]">✓ ON</span>
                          ) : owned ? (
                            <span className="text-[#9fffa0]">FREE</span>
                          ) : (
                            <>
                              <CoinIcon size={10} />
                              <span className="text-[#ffe838]">{cost}</span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {decorSub === 'emote' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {EMOTES.map((e) => {
                    const owned = isItemUnlocked('emote', e.id);
                    const cost = getCustomItemCost('emote', e.id);
                    const active = effectiveEmote === e.id;
                    const equipped = save.emote === e.id;
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() =>
                          handleSelectOrBuyCustom('emote', e.id, e.label, { emote: e.id })
                        }
                        className={`rounded-xl border-2 p-3 bg-[#3563bd]/70 flex flex-col items-center gap-1 cursor-pointer ${
                          active ? 'border-[#5eff42] ring-2 ring-[#5eff42]' : 'border-white/35'
                        }`}
                      >
                        <span className="text-3xl">{e.emoji}</span>
                        <span className="text-xs font-extrabold">{e.label}</span>
                        <span className="text-[9px] font-black flex items-center gap-0.5 tabular-nums">
                          {equipped ? (
                            <span className="text-[#5eff42]">✓ ON</span>
                          ) : owned ? (
                            <span className="text-[#9fffa0]">FREE</span>
                          ) : (
                            <>
                              <CoinIcon size={10} />
                              <span className="text-[#ffe838]">{cost}</span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="pt-1 text-center text-[10px] font-black text-white/75">
                Buy once · Switch free forever
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating 1-Time Unlock & Equip Confirmation Bar when previewing a locked customization */}
      {pendingBuy && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-50 bg-[#07153a]/96 border-2 border-[#ffe838] rounded-2xl px-3 py-2 shadow-2xl flex items-center gap-2.5 max-w-[94%]">
          <div className="min-w-0">
            <div className="text-[11px] font-black text-white truncate capitalize">
              Preview: {pendingBuy.label}
            </div>
            <div className="text-[9.5px] font-bold text-[#7cf3ff] leading-tight">
              1-time unlock · Free forever after
            </div>
          </div>
          <button
            type="button"
            onClick={clearPreview}
            className="wz-btn-gray px-2.5 h-8 rounded-lg text-[11px] font-black text-white cursor-pointer shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (save.coins < pendingBuy.cost) {
                showHint(
                  `Need ${(pendingBuy.cost - save.coins).toLocaleString()} more coins to unlock`
                );
                return;
              }
              const ok = onUnlockCustomItems(pendingBuy.keys, pendingBuy.cost, {
                custom: pendingBuy.custom,
                selectSkinId: pendingBuy.selectSkinId,
                arenaTheme: pendingBuy.arenaTheme,
                foodTheme: pendingBuy.foodTheme,
                emote: pendingBuy.emote,
                label: pendingBuy.label,
              });
              if (ok) {
                if (pendingBuy.selectSkinId) setFocusedSkinId(pendingBuy.selectSkinId);
                clearPreview();
                setUpgradeFlash(true);
                window.setTimeout(() => setUpgradeFlash(false), 450);
              }
            }}
            className={`px-3 h-8 rounded-lg text-[11px] font-black flex items-center gap-1 cursor-pointer shrink-0 ${
              save.coins >= pendingBuy.cost
                ? 'wz-btn-green text-white'
                : 'wz-btn-gray text-white/85'
            }`}
          >
            <span>Unlock</span>
            <CoinIcon size={13} />
            <span className="tabular-nums">{pendingBuy.cost.toLocaleString()}</span>
          </button>
        </div>
      )}

      {hintMsg && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-50 bg-[#0b1b47]/95 border-2 border-[#ffe838] text-white text-xs font-black px-4 py-1.5 rounded-xl shadow-xl whitespace-nowrap">
          {hintMsg}
        </div>
      )}
    </div>
  );
}
