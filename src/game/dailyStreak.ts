import { getTodayDateKey } from './dailyMissions';
import type { DailyStreakState } from './types';

export const STREAK_REWARDS = [30, 55, 85, 130, 195, 290, 520] as const;

export function createDefaultDailyStreak(): DailyStreakState {
  return {
    currentStreak: 0,
    bestStreak: 0,
    lastClaimDateKey: null,
  };
}

function getYesterdayDateKey(now = new Date()): string {
  const prev = new Date(now);
  prev.setDate(prev.getDate() - 1);
  return getTodayDateKey(prev);
}

export function getDailyStreakStatus(state?: DailyStreakState | null, now = new Date()) {
  const safe: DailyStreakState = state
    ? {
        currentStreak: Math.max(0, Math.floor(state.currentStreak || 0)),
        bestStreak: Math.max(0, Math.floor(state.bestStreak || 0)),
        lastClaimDateKey: state.lastClaimDateKey || null,
      }
    : createDefaultDailyStreak();

  const today = getTodayDateKey(now);
  const yesterday = getYesterdayDateKey(now);

  const claimedToday = safe.lastClaimDateKey === today;
  const isConsecutive = safe.lastClaimDateKey === yesterday;

  // Displayed streak: keeps today's or yesterday's streak alive; resets to 0 if player missed a full day
  const activeStreak = claimedToday || isConsecutive ? safe.currentStreak : 0;

  // Next reward day index (0..6) inside the 7-day escalating coin cycle
  const nextStreakCount = claimedToday ? activeStreak : activeStreak + 1;
  const daySlotIndex = ((Math.max(1, nextStreakCount) - 1) % STREAK_REWARDS.length);
  const todayReward = STREAK_REWARDS[daySlotIndex];

  return {
    today,
    claimedToday,
    canClaim: !claimedToday,
    activeStreak,
    bestStreak: Math.max(safe.bestStreak, activeStreak),
    nextStreakCount,
    daySlotIndex, // 0..6 highlighted card
    todayReward,
    cycleDaysClaimed: claimedToday ? daySlotIndex + 1 : daySlotIndex,
  };
}

export function claimDailyStreak(
  state?: DailyStreakState | null,
  now = new Date()
): { next: DailyStreakState; reward: number; newStreak: number } | null {
  const status = getDailyStreakStatus(state, now);
  if (!status.canClaim) return null;

  const newStreak = status.nextStreakCount;
  const reward = status.todayReward;
  return {
    reward,
    newStreak,
    next: {
      currentStreak: newStreak,
      bestStreak: Math.max(status.bestStreak, newStreak),
      lastClaimDateKey: status.today,
    },
  };
}
