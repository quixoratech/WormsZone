export type AppScreen = 'LOBBY' | 'PLAYING' | 'ONLINE_LOBBY' | 'ONLINE_PLAYING';

export type ActiveModal =
  | null
  | 'MODES'
  | 'WORKSHOP'
  | 'SHOP'
  | 'PROFILE'
  | 'LEADERBOARD'
  | 'SETTINGS'
  | 'DAILY_MISSIONS'
  | 'DAILY_STREAK';

export type GameModeId = 'infinity' | 'time' | 'treasure' | 'goldrush' | 'online';

export type PotionType = 'magnet' | 'multiplier' | 'radar' | 'speed' | 'mobility' | 'zoom';

export type SkinRarity = 'Basic' | 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythical';

export type HeadAccessoryId =
  | 'none'
  | 'witch_hat'
  | 'goblin_cap'
  | 'bandana'
  | 'pirate_hat'
  | 'crown'
  | 'helmet'
  | 'halo'
  | 'goggles'
  | 'ears'
  | 'horns'
  | 'visor';

export type TrailStyleId =
  | 'default'
  | 'gold_spark'
  | 'neon_cyan'
  | 'plasma_pink'
  | 'emerald_mist'
  | 'fire_ember'
  | 'rainbow_flux';

export type ArenaThemeId =
  | 'classic_blue'
  | 'dungeon'
  | 'warm_sand'
  | 'cocoa_grid'
  | 'violet_floral'
  | 'winter_snow'
  | 'ruby_swirl'
  | 'cyber_grid'
  | 'sakura_zen'
  | 'emerald_jungle'
  | 'lava_forge'
  | 'starry_cosmos';

export type FoodThemeId = 'classic' | 'candy' | 'glow' | 'mushroom';

export type EmoteId = 'none' | 'wink' | 'party' | 'bomb' | 'pumpkin';

export type ControlPreset = 'joystick' | 'follow' | 'floating' | 'tap';

export type QualityPreset = 'low' | 'balanced' | 'high' | 'ultra';

export type ParticleDensity = 'low' | 'normal' | 'high' | 'ultra';

export type EyeStyle = 'classic' | 'angry' | 'cute' | 'cool' | 'wide';
export type MouthStyle = 'oval' | 'smile' | 'fangs' | 'tongue' | 'grin';

export type WormPattern =
  | 'solid'
  | 'stripe'
  | 'rings'
  | 'zigzag'
  | 'spots'
  | 'patchwork'
  | 'scales'
  | 'armor'
  | 'festive'
  | 'rainbow';

export type SkinAbilityKind =
  | 'boost_saver'
  | 'magnet_aura'
  | 'coin_greed'
  | 'ghost_start'
  | 'turbo_rush'
  | 'giant_growth'
  | 'razor_turn'
  | 'potion_master';

export interface SkinAbility {
  kind: SkinAbilityKind;
  icon: string;
  name: string;
  desc: string;
}

export interface WormSkin {
  id: string;
  name: string;
  rarity: SkinRarity;
  price: number;
  requiredLevel: number;
  primary: string;
  secondary: string;
  accent: string;
  belly?: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  headAccessory?: HeadAccessoryId;
  perks: PotionType[];
  cardGradient: [string, string];
  borderColor: string;
  isPremium?: boolean;
  ability?: SkinAbility;
}

export interface CustomAppearance {
  color: string;
  secondary: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  accessory: HeadAccessoryId;
  trailStyle: TrailStyleId;
  auraEnabled: boolean;
}

export interface GameSettings {
  musicVolume: number; // 0..10
  soundVolume: number; // 0..10
  quality: QualityPreset;
  minimapPos: 'left' | 'right';
  minimapSize: 1 | 1.2 | 1.5;
  showInterface: boolean;
  showOverlay: boolean;
  handedness: 'left' | 'right';
  controlPreset: ControlPreset;
  language: string;
  vibrationEnabled: boolean;
  showPerfMonitor: boolean;
  showPerfGraph: boolean;
  highPerformanceMode: boolean;
  fpsCap30: boolean;
  workerRendering: boolean;
  joystickSensitivity: number; // 0.4..2.0 (1.0 = balanced linear)
  // Advanced graphics settings for higher-end devices (all opt-in / safe defaults)
  resolutionScale: number; // 0.75 | 1 | 1.25 | 1.5 | 2
  bloomGlow: boolean;
  dynamicShadows: boolean;
  ambientLighting: boolean;
  antiAliasing: boolean;
  particleDensity: ParticleDensity;
}

export interface PlayerStats {
  bestScore: number;
  bestSurvivalSec: number;
  wormsDefeated: number;
  gamesPlayed: number;
  totalPlaySec: number;
  totalCoinsCollected: number;
  totalFoodEaten: number;
  chestsOpened: number;
  potionsUsed: number;
}

export interface PlayerSave {
  nickname: string;
  countryFlag?: string;
  playerBio?: string;
  avatarFrame?: 'gold' | 'emerald' | 'cyber' | 'royal' | 'crimson' | 'rainbow';
  level: number;
  xp: number;
  coins: number;
  apples: number;
  maxApples: number;
  lastAppleTime: number;
  lastFreeChestTime: number;
  lastFreeCoinsTime: number;
  lastFreeApplesTime: number;
  selectedSkinId: string;
  ownedSkinIds: string[];
  favoriteSkinIds: string[];
  skinLevels: Record<string, number>; // 1..5 per owned skin
  customAppearance: CustomAppearance;
  unlockedCustomItems: string[]; // one-time unlocked customization keys (free to switch after first purchase)
  arenaTheme: ArenaThemeId;
  foodTheme: FoodThemeId;
  emote: EmoteId;
  potionLevels: Record<PotionType, number>; // 0..7 (+2s per level, base 10s)
  inventory: {
    magnet: number;
    speed: number;
    zoom: number;
  };
  stats: PlayerStats;
  claimedAchievements: string[];
  dailyMissions: DailyMissionsState;
  dailyStreak: DailyStreakState;
  settings: GameSettings;
}

export interface DailyStreakState {
  currentStreak: number;
  bestStreak: number;
  lastClaimDateKey: string | null;
}

export type DailyMissionMetric =
  | 'food'
  | 'survive'
  | 'kills'
  | 'coins'
  | 'mass'
  | 'games'
  | 'potions'
  | 'chests';

export type DailyMissionTier = 'easy' | 'medium' | 'hard';

export interface DailyMissionItem {
  id: string;
  metric: DailyMissionMetric;
  tier?: DailyMissionTier;
  icon: string;
  title: string;
  target: number;
  progress: number;
  reward: number;
  claimed: boolean;
}

export interface DailyMissionsState {
  dateKey: string;
  missions: DailyMissionItem[];
  bonusClaimed: boolean;
  claimedMilestones?: number[];
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category?: string;
  tier: 'bronze' | 'silver' | 'gold';
  target: number;
  reward: number;
  getValue: (save: PlayerSave) => number;
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  isPlayer: boolean;
}

export interface ActiveBuffHUD {
  type: PotionType;
  remaining: number;
  total: number;
}

export interface MissionHUD {
  label: string;
  current: number;
  target: number;
  timeLeft: number;
  totalTime: number;
  rewardCoins: number;
}

export interface HudSnapshot {
  score: number;
  rank: number;
  totalInArena: number;
  coins: number;
  defeated: number;
  lifetimeSec: number;
  timeRemainingSec: number | null; // null in infinity
  leaderboard: LeaderboardEntry[];
  buffs: ActiveBuffHUD[];
  mission: MissionHUD | null;
  boosting: boolean;
  fps: number;
  pingMs?: number | null;
  killToast: { id: number; text: string } | null;
  missionToast: { id: number; text: string } | null;
  emoteActive: EmoteId;
  comboCount?: number;
  comboMult?: number;
  killStreak?: number;
  slipstreamPct?: number; // 0..100 drafting charge
  dashCooldownPct?: number; // 0 = ready, 1 = cooling down
}

export interface RunSummary {
  mode: GameModeId;
  rank: number;
  mass: number;
  coinsCollected: number;
  defeated: number;
  lifetimeSec: number;
  xpEarned: number;
  rankingBonus: number;
  timeBonus: number;
  killBonus: number;
  totalBonusCoins: number;
  canRevive: boolean;
  revivedAlready: boolean;
  isTimeUp: boolean;
}

// --- Real-time 10-player WebSocket Multiplayer Types ---

export interface OnlineLobbyPlayer {
  id: string;
  name: string;
  skinId: string;
  skinLevel: number;
  primary: string;
  secondary: string;
  accent: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  accessory: HeadAccessoryId;
  trailStyle: TrailStyleId;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
}

export interface OnlineLobbyState {
  roomCode: string;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  maxPlayers: number;
  countdownSec: number | null;
  players: OnlineLobbyPlayer[];
  selfId: string;
  onlineTotal: number;
}

export interface OnlineRoomSummary {
  roomCode: string;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'countdown' | 'playing';
  hostName: string;
}

export interface OnlineWormState {
  id: string;
  name: string;
  skinId: string;
  skinLevel: number;
  primary: string;
  secondary: string;
  accent: string;
  pattern: WormPattern;
  eyeStyle: EyeStyle;
  mouthStyle: MouthStyle;
  accessory: HeadAccessoryId;
  trailStyle: TrailStyleId;
  angle: number;
  mass: number;
  radius: number;
  kills: number;
  coins: number;
  boosting: boolean;
  alive: boolean;
  shield: number;
  isBot: boolean;
  emote: EmoteId;
  // Compact flat [x0, y0, x1, y1, ...] coordinate array for minimal WS bandwidth
  pts: number[];
}

export interface OnlineFoodState {
  id: number;
  x: number;
  y: number;
  v: number;
  si: number;
  c: number; // 1 = coin, 0 = food
  cp: number; // 1 = corpse
}

export interface OnlineSnapshotPayload {
  t: number;
  timeLeft: number;
  worldSize: number;
  worms: OnlineWormState[];
  foods: OnlineFoodState[];
  killFeed?: { id: number; text: string } | null;
}
