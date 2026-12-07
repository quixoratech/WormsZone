import type {
  DailyMissionItem,
  DailyMissionMetric,
  DailyMissionsState,
  DailyMissionTier,
} from './types';

export const DAILY_QUEST_COUNT = 8;
export const DAILY_ALL_CLEAR_BONUS = 280;

export const DAILY_MILESTONES: Array<{ count: number; reward: number; label: string }> = [
  { count: 3, reward: 65, label: '3 Quests' },
  { count: 6, reward: 140, label: '6 Quests' },
  { count: 8, reward: DAILY_ALL_CLEAR_BONUS, label: 'All 8' },
];

interface MissionVariant {
  tier: DailyMissionTier;
  title: string;
  target: number;
  reward: number;
}

interface MissionTemplate {
  metric: DailyMissionMetric;
  icon: string;
  variants: Record<DailyMissionTier, MissionVariant[]>;
}

// Rebalanced economy: lower fair coin rewards for easy/early tasks, scaling up for hard goals
const MISSION_POOL: MissionTemplate[] = [
  {
    metric: 'food',
    icon: '🍎',
    variants: {
      easy: [
        { tier: 'easy', title: 'Eat 30 treats', target: 30, reward: 20 },
        { tier: 'easy', title: 'Eat 50 treats', target: 50, reward: 30 },
      ],
      medium: [
        { tier: 'medium', title: 'Eat 140 treats', target: 140, reward: 65 },
        { tier: 'medium', title: 'Eat 200 treats', target: 200, reward: 85 },
      ],
      hard: [
        { tier: 'hard', title: 'Eat 360 treats', target: 360, reward: 145 },
        { tier: 'hard', title: 'Eat 480 treats', target: 480, reward: 180 },
      ],
    },
  },
  {
    metric: 'survive',
    icon: '⏱️',
    variants: {
      easy: [
        { tier: 'easy', title: 'Survive 45s total', target: 45, reward: 25 },
        { tier: 'easy', title: 'Survive 75s total', target: 75, reward: 35 },
      ],
      medium: [
        { tier: 'medium', title: 'Survive 3m total', target: 180, reward: 75 },
        { tier: 'medium', title: 'Survive 4m total', target: 240, reward: 95 },
      ],
      hard: [
        { tier: 'hard', title: 'Survive 7m total', target: 420, reward: 155 },
        { tier: 'hard', title: 'Survive 9m total', target: 540, reward: 190 },
      ],
    },
  },
  {
    metric: 'kills',
    icon: '⚔️',
    variants: {
      easy: [
        { tier: 'easy', title: 'Defeat 1 worm', target: 1, reward: 25 },
        { tier: 'easy', title: 'Defeat 2 worms', target: 2, reward: 40 },
      ],
      medium: [
        { tier: 'medium', title: 'Defeat 5 worms', target: 5, reward: 85 },
        { tier: 'medium', title: 'Defeat 7 worms', target: 7, reward: 105 },
      ],
      hard: [
        { tier: 'hard', title: 'Defeat 12 worms', target: 12, reward: 175 },
        { tier: 'hard', title: 'Defeat 16 worms', target: 16, reward: 215 },
      ],
    },
  },
  {
    metric: 'coins',
    icon: '🪙',
    variants: {
      easy: [
        { tier: 'easy', title: 'Collect 8 coins', target: 8, reward: 20 },
        { tier: 'easy', title: 'Collect 14 coins', target: 14, reward: 30 },
      ],
      medium: [
        { tier: 'medium', title: 'Collect 35 coins', target: 35, reward: 70 },
        { tier: 'medium', title: 'Collect 50 coins', target: 50, reward: 95 },
      ],
      hard: [
        { tier: 'hard', title: 'Collect 90 coins', target: 90, reward: 155 },
        { tier: 'hard', title: 'Collect 125 coins', target: 125, reward: 195 },
      ],
    },
  },
  {
    metric: 'mass',
    icon: '⚖️',
    variants: {
      easy: [
        { tier: 'easy', title: 'Reach 250 mass', target: 250, reward: 25 },
        { tier: 'easy', title: 'Reach 450 mass', target: 450, reward: 35 },
      ],
      medium: [
        { tier: 'medium', title: 'Reach 1,200 mass', target: 1200, reward: 80 },
        { tier: 'medium', title: 'Reach 2,000 mass', target: 2000, reward: 105 },
      ],
      hard: [
        { tier: 'hard', title: 'Reach 4,500 mass', target: 4500, reward: 170 },
        { tier: 'hard', title: 'Reach 7,000 mass', target: 7000, reward: 210 },
      ],
    },
  },
  {
    metric: 'games',
    icon: '🎮',
    variants: {
      easy: [
        { tier: 'easy', title: 'Play 1 match', target: 1, reward: 20 },
        { tier: 'easy', title: 'Play 2 matches', target: 2, reward: 30 },
      ],
      medium: [
        { tier: 'medium', title: 'Play 4 matches', target: 4, reward: 65 },
        { tier: 'medium', title: 'Play 5 matches', target: 5, reward: 80 },
      ],
      hard: [
        { tier: 'hard', title: 'Play 8 matches', target: 8, reward: 140 },
        { tier: 'hard', title: 'Play 10 matches', target: 10, reward: 170 },
      ],
    },
  },
  {
    metric: 'potions',
    icon: '🧪',
    variants: {
      easy: [
        { tier: 'easy', title: 'Use 1 potion', target: 1, reward: 20 },
        { tier: 'easy', title: 'Use 2 potions', target: 2, reward: 35 },
      ],
      medium: [
        { tier: 'medium', title: 'Use 4 potions', target: 4, reward: 70 },
        { tier: 'medium', title: 'Use 6 potions', target: 6, reward: 95 },
      ],
      hard: [
        { tier: 'hard', title: 'Use 10 potions', target: 10, reward: 150 },
        { tier: 'hard', title: 'Use 14 potions', target: 14, reward: 185 },
      ],
    },
  },
  {
    metric: 'chests',
    icon: '🧰',
    variants: {
      easy: [
        { tier: 'easy', title: 'Open 1 chest', target: 1, reward: 30 },
      ],
      medium: [
        { tier: 'medium', title: 'Open 3 chests', target: 3, reward: 85 },
      ],
      hard: [
        { tier: 'hard', title: 'Open 6 chests', target: 6, reward: 175 },
      ],
    },
  },
];

const TIER_SLOTS: DailyMissionTier[] = [
  'easy',
  'easy',
  'easy',
  'medium',
  'medium',
  'medium',
  'hard',
  'hard',
];

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDailyMissions(dateKey = getTodayDateKey()): DailyMissionsState {
  // Shuffle all 8 distinct metrics and pair them with 3 easy, 3 medium, 2 hard tiers
  const pool = [...MISSION_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const missions: DailyMissionItem[] = pool.slice(0, DAILY_QUEST_COUNT).map((tpl, idx) => {
    const tier = TIER_SLOTS[idx] ?? 'medium';
    const list = tpl.variants[tier];
    const variant = list[Math.floor(Math.random() * list.length)];
    return {
      id: `${dateKey}_${tpl.metric}_${tier}_${idx}`,
      metric: tpl.metric,
      tier: variant.tier,
      icon: tpl.icon,
      title: variant.title,
      target: variant.target,
      progress: 0,
      reward: variant.reward,
      claimed: false,
    };
  });

  return {
    dateKey,
    missions,
    bonusClaimed: false,
    claimedMilestones: [],
  };
}

export function ensureFreshDailyMissions(
  existing?: DailyMissionsState | null
): DailyMissionsState {
  const today = getTodayDateKey();
  if (
    existing &&
    existing.dateKey === today &&
    Array.isArray(existing.missions) &&
    existing.missions.length === DAILY_QUEST_COUNT
  ) {
    return existing.claimedMilestones
      ? existing
      : { ...existing, claimedMilestones: [] };
  }
  return generateDailyMissions(today);
}

export interface DailyProgressDelta {
  food?: number;
  surviveSec?: number;
  kills?: number;
  coins?: number;
  maxMass?: number;
  games?: number;
  potions?: number;
  chests?: number;
}

export function applyDailyMissionDelta(
  state: DailyMissionsState,
  delta: DailyProgressDelta
): { next: DailyMissionsState; newlyCompleted: DailyMissionItem[] } {
  const fresh = ensureFreshDailyMissions(state);
  const newlyCompleted: DailyMissionItem[] = [];
  let changed = fresh !== state;

  const missions = fresh.missions.map((m) => {
    if (m.progress >= m.target) return m;
    let nextProg = m.progress;
    switch (m.metric) {
      case 'food':
        if (delta.food) nextProg += delta.food;
        break;
      case 'survive':
        if (delta.surviveSec) nextProg += delta.surviveSec;
        break;
      case 'kills':
        if (delta.kills) nextProg += delta.kills;
        break;
      case 'coins':
        if (delta.coins) nextProg += delta.coins;
        break;
      case 'mass':
        if (delta.maxMass && delta.maxMass > nextProg) nextProg = delta.maxMass;
        break;
      case 'games':
        if (delta.games) nextProg += delta.games;
        break;
      case 'potions':
        if (delta.potions) nextProg += delta.potions;
        break;
      case 'chests':
        if (delta.chests) nextProg += delta.chests;
        break;
    }
    nextProg = Math.min(m.target, Math.floor(nextProg));
    if (nextProg === m.progress) return m;
    changed = true;
    const updated = { ...m, progress: nextProg };
    if (m.progress < m.target && nextProg >= m.target) {
      newlyCompleted.push(updated);
    }
    return updated;
  });

  if (!changed) return { next: fresh, newlyCompleted: [] };
  return {
    next: { ...fresh, missions },
    newlyCompleted,
  };
}

export function countClaimableDailyMissions(state: DailyMissionsState): number {
  const fresh = ensureFreshDailyMissions(state);
  const readyQuests = fresh.missions.filter((m) => !m.claimed && m.progress >= m.target).length;
  const claimedCount = fresh.missions.filter((m) => m.claimed).length;
  const claimedSet = new Set(fresh.claimedMilestones ?? []);
  let milestoneReady = 0;
  for (const ms of DAILY_MILESTONES) {
    if (ms.count === DAILY_QUEST_COUNT) {
      if (claimedCount >= ms.count && !fresh.bonusClaimed && !claimedSet.has(ms.count)) {
        milestoneReady++;
      }
    } else if (claimedCount >= ms.count && !claimedSet.has(ms.count)) {
      milestoneReady++;
    }
  }
  return readyQuests + milestoneReady;
}

export function formatTimeUntilMidnight(now = new Date()): string {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return `${hrs}h ${mins}m`;
}
