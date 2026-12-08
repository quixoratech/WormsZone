import { ensureFreshDailyMissions, generateDailyMissions } from './dailyMissions';
import { createDefaultDailyStreak } from './dailyStreak';
import type { PlayerSave, QualityPreset, SkinRarity } from './types';

const STORAGE_KEY = 'wormszone_arena_save_v1';
const APPLE_REGEN_MS = 180_000; // +1 apple every 3 minutes
export const MAX_SKIN_LEVEL = 5;

export type CustomItemCategory =
  | 'color'
  | 'secondary'
  | 'pattern'
  | 'eye'
  | 'mouth'
  | 'hat'
  | 'trail'
  | 'bg'
  | 'food'
  | 'emote';

export function customItemKey(category: CustomItemCategory, id: string): string {
  return `${category}:${id.toLowerCase()}`;
}

export const DEFAULT_UNLOCKED_CUSTOM_ITEMS: string[] = [
  'color:#f4f6fb',
  'secondary:#dfe5f2',
  'pattern:solid',
  'eye:classic',
  'mouth:oval',
  'hat:none',
  'trail:default',
  'bg:classic_blue',
  'food:classic',
  'emote:none',
  'emote:wink',
];

const PREMIUM_NEON_COLORS = new Set([
  '#00f0ff',
  '#ff2bd6',
  '#ffcb38',
  '#10e878',
  '#b8ff2c',
  '#ff5e7e',
  '#c084fc',
  '#f59e0b',
]);

export function getCustomItemCost(category: CustomItemCategory, id: string): number {
  const key = customItemKey(category, id);
  if (DEFAULT_UNLOCKED_CUSTOM_ITEMS.includes(key)) return 0;
  switch (category) {
    case 'color':
      return PREMIUM_NEON_COLORS.has(id.toLowerCase()) ? 65 : 40;
    case 'secondary':
      return PREMIUM_NEON_COLORS.has(id.toLowerCase()) ? 55 : 35;
    case 'pattern':
      if (id === 'rainbow') return 200;
      if (id === 'scales' || id === 'armor' || id === 'festive') return 140;
      if (id === 'zigzag' || id === 'patchwork') return 110;
      return 80;
    case 'eye':
      return id === 'cool' || id === 'angry' ? 85 : 65;
    case 'mouth':
      return id === 'fangs' || id === 'grin' ? 85 : 65;
    case 'hat':
      if (id === 'crown' || id === 'halo' || id === 'horns' || id === 'visor') return 170;
      return 110;
    case 'trail':
      if (id === 'rainbow_flux') return 230;
      if (id === 'gold_spark') return 180;
      return 125;
    case 'bg':
      if (id === 'starry_cosmos' || id === 'lava_forge' || id === 'cyber_grid') return 160;
      return 95;
    case 'food':
      return id === 'glow' ? 120 : 85;
    case 'emote':
      return 60;
    default:
      return 50;
  }
}

export function getSkinUpgradeCost(rarity: SkinRarity, currentLevel: number): number {
  const baseByRarity: Record<SkinRarity, number> = {
    Basic: 180,
    Common: 260,
    Rare: 420,
    Epic: 650,
    Legendary: 950,
    Mythical: 1350,
  };
  const base = baseByRarity[rarity] || 300;
  return Math.round(base * Math.pow(1.65, Math.max(0, currentLevel - 1)));
}

export function getSkinBonuses(level: number) {
  const lv = Math.max(1, Math.min(MAX_SKIN_LEVEL, level));
  const steps = lv - 1;
  return {
    level: lv,
    bonusStartMass: steps * 5, // up to +20 start mass at Lv.5
    turnBoostPct: steps * 3, // up to +12% turn agility
    perkExtraSec: steps * 2, // up to +8s starter perk duration
    scoreBonusPct: steps * 8, // up to +32% score & coin bonus
    hasAura: lv >= 3, // luminous aura unlocked at Lv.3+
  };
}

function detectDefaultQuality(): QualityPreset {
  if (typeof navigator === 'undefined') return 'balanced';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  // Auto-optimize for low-end devices like Realme C11 (2-3GB) & Infinix Smart 9 HD (3-4GB)
  if (mem <= 3 || cores <= 4) return 'low';
  if (mem <= 4) return 'balanced';
  return 'balanced';
}

export function createDefaultSave(): PlayerSave {
  const now = Date.now();
  return {
    nickname: 'Player_' + String(Math.floor(1000 + Math.random() * 8999)),
    countryFlag: '🌐',
    playerBio: 'Arena Challenger',
    avatarFrame: 'gold',
    level: 1,
    xp: 0,
    coins: 750, // friendly starter coins to try skin upgrades & customizations
    apples: 20,
    maxApples: 20,
    lastAppleTime: now,
    lastFreeChestTime: 0,
    lastFreeCoinsTime: 0,
    lastFreeApplesTime: 0,
    selectedSkinId: 'mony',
    ownedSkinIds: ['mony'],
    favoriteSkinIds: [],
    skinLevels: { mony: 1 },
    customAppearance: {
      color: '#f4f6fb',
      secondary: '#dfe5f2',
      pattern: 'solid',
      eyeStyle: 'classic',
      mouthStyle: 'oval',
      accessory: 'none',
      trailStyle: 'default',
      auraEnabled: true,
    },
    unlockedCustomItems: [...DEFAULT_UNLOCKED_CUSTOM_ITEMS],
    arenaTheme: 'classic_blue',
    foodTheme: 'classic',
    emote: 'wink',
    potionLevels: {
      magnet: 0,
      multiplier: 0,
      radar: 0,
      speed: 0,
      mobility: 0,
      zoom: 0,
    },
    inventory: {
      magnet: 1,
      speed: 2,
      zoom: 1,
    },
    stats: {
      bestScore: 0,
      bestSurvivalSec: 0,
      wormsDefeated: 0,
      gamesPlayed: 0,
      totalPlaySec: 0,
      totalCoinsCollected: 0,
      totalFoodEaten: 0,
      chestsOpened: 0,
      potionsUsed: 0,
    },
    claimedAchievements: [],
    dailyMissions: generateDailyMissions(),
    dailyStreak: createDefaultDailyStreak(),
    settings: {
      musicVolume: 4,
      soundVolume: 6,
      quality: detectDefaultQuality(),
      minimapPos: 'right',
      minimapSize: 1.2,
      showInterface: true,
      showOverlay: true,
      handedness: 'right',
      controlPreset: 'floating',
      language: 'en',
      vibrationEnabled: true,
      showPerfMonitor: true,
      showPerfGraph: false,
      highPerformanceMode: false,
      fpsCap30: detectDefaultQuality() === 'low',
      workerRendering: true,
      joystickSensitivity: 1.0,
      resolutionScale: 1,
      bloomGlow: false,
      dynamicShadows: false,
      ambientLighting: false,
      antiAliasing: detectDefaultQuality() !== 'low',
      particleDensity: detectDefaultQuality() === 'low' ? 'low' : 'normal',
    },
  };
}

export function xpForNextLevel(level: number): number {
  return Math.floor(150 * Math.pow(1.28, Math.max(0, level - 1)));
}

export function applyXpGain(save: PlayerSave, xpGain: number): { level: number; xp: number } {
  let level = save.level;
  let xp = save.xp + Math.max(0, Math.floor(xpGain));
  while (xp >= xpForNextLevel(level) && level < 200) {
    xp -= xpForNextLevel(level);
    level += 1;
  }
  return { level, xp };
}

export function loadSave(): PlayerSave {
  const base = createDefaultSave();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const ownedSkinIds =
      Array.isArray(parsed.ownedSkinIds) && parsed.ownedSkinIds.length > 0
        ? parsed.ownedSkinIds
        : ['mony'];
    const skinLevels: Record<string, number> = { mony: 1, ...(parsed.skinLevels || {}) };
    for (const id of ownedSkinIds) {
      if (!skinLevels[id] || skinLevels[id] < 1) skinLevels[id] = 1;
    }

    const mergedCustom = { ...base.customAppearance, ...(parsed.customAppearance || {}) };
    const mergedArena = parsed.arenaTheme || base.arenaTheme;
    const mergedFood = parsed.foodTheme || base.foodTheme;
    const mergedEmote = parsed.emote || base.emote;
    const unlockedSet = new Set<string>([
      ...DEFAULT_UNLOCKED_CUSTOM_ITEMS,
      ...(Array.isArray(parsed.unlockedCustomItems) ? parsed.unlockedCustomItems : []),
      // Preserve anything currently equipped by returning players as already owned
      customItemKey('color', mergedCustom.color),
      customItemKey('secondary', mergedCustom.secondary),
      customItemKey('pattern', mergedCustom.pattern),
      customItemKey('eye', mergedCustom.eyeStyle),
      customItemKey('mouth', mergedCustom.mouthStyle),
      customItemKey('hat', mergedCustom.accessory || 'none'),
      customItemKey('trail', mergedCustom.trailStyle || 'default'),
      customItemKey('bg', mergedArena),
      customItemKey('food', mergedFood),
      customItemKey('emote', mergedEmote),
    ]);

    const merged: PlayerSave = {
      ...base,
      ...parsed,
      skinLevels,
      customAppearance: mergedCustom,
      unlockedCustomItems: Array.from(unlockedSet),
      potionLevels: { ...base.potionLevels, ...(parsed.potionLevels || {}) },
      inventory: { ...base.inventory, ...(parsed.inventory || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      ownedSkinIds,
      favoriteSkinIds: Array.isArray(parsed.favoriteSkinIds) ? parsed.favoriteSkinIds : [],
      claimedAchievements: Array.isArray(parsed.claimedAchievements) ? parsed.claimedAchievements : [],
      dailyMissions: ensureFreshDailyMissions(parsed.dailyMissions),
      dailyStreak: { ...base.dailyStreak, ...(parsed.dailyStreak || {}) },
    };
    // One-time upgrade so returning players immediately get the new dynamic floating joystick
    if (!localStorage.getItem('wz_floating_ctrl_migrated')) {
      localStorage.setItem('wz_floating_ctrl_migrated', '1');
      if (merged.settings.controlPreset === 'joystick') {
        merged.settings.controlPreset = 'floating';
      }
    }
    // One-time upgrade so returning players with old default (false) see the fixed FPS & Ping monitor
    if (!localStorage.getItem('wz_perf_monitor_migrated_v1')) {
      localStorage.setItem('wz_perf_monitor_migrated_v1', '1');
      merged.settings.showPerfMonitor = true;
    }
    // Regenerate apples based on elapsed time
    if (merged.apples < merged.maxApples) {
      const now = Date.now();
      const elapsed = Math.max(0, now - (merged.lastAppleTime || now));
      const gained = Math.floor(elapsed / APPLE_REGEN_MS);
      if (gained > 0) {
        merged.apples = Math.min(merged.maxApples, merged.apples + gained);
        merged.lastAppleTime = now - (elapsed % APPLE_REGEN_MS);
      }
    }
    return merged;
  } catch {
    return base;
  }
}

export function persistSave(save: PlayerSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

export function resetSave(): PlayerSave {
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}
