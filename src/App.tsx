/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DailyMissionsModal } from './components/DailyMissionsModal';
import { DailyStreakModal } from './components/DailyStreakModal';
import { LastChanceModal, PauseModal, ResultModal } from './components/EndModals';
import { GameHUD, type PerfSubscribeFn } from './components/GameHUD';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LobbyScreen } from './components/LobbyScreen';
import { ModeSelectModal } from './components/ModeSelectModal';
import { OnlineLobbyScreen } from './components/OnlineLobbyScreen';
import { ProfileModal } from './components/ProfileModal';
import { ReplayModal } from './components/ReplayModal';
import { SettingsModal } from './components/SettingsModal';
import { ShopModal } from './components/ShopModal';
import { WorkshopModal } from './components/WorkshopModal';
import { soundEngine } from './game/audio';
import {
  applyDailyMissionDelta,
  countClaimableDailyMissions,
  DAILY_ALL_CLEAR_BONUS,
  ensureFreshDailyMissions,
} from './game/dailyMissions';
import { claimDailyStreak } from './game/dailyStreak';
import { ACHIEVEMENTS, GAME_MODES, getSkinById, POTION_INFO } from './game/data';
import { WormsGameEngine } from './game/engine';
import { haptics } from './game/haptics';
import { OnlineClient } from './game/onlineClient';
import { OnlineArenaRenderer } from './game/onlineRenderer';
import type { ReplayRecording } from './game/replayBuffer';
import {
  applyXpGain,
  getSkinUpgradeCost,
  loadSave,
  MAX_SKIN_LEVEL,
  persistSave,
  resetSave,
} from './game/storage';
import type {
  ActiveModal,
  AppScreen,
  ArenaThemeId,
  CustomAppearance,
  EmoteId,
  FoodThemeId,
  GameModeId,
  GameSettings,
  HudSnapshot,
  OnlineLobbyState,
  PlayerSave,
  PotionType,
  RunSummary,
} from './game/types';

const FREE_CHEST_CD = 15 * 60 * 1000;

const INITIAL_HUD: HudSnapshot = {
  score: 15,
  rank: 120,
  totalInArena: 125,
  coins: 0,
  defeated: 0,
  lifetimeSec: 0,
  timeRemainingSec: null,
  leaderboard: [],
  buffs: [],
  mission: null,
  boosting: false,
  fps: 60,
  pingMs: 0,
  killToast: null,
  missionToast: null,
  emoteActive: 'none',
};

export default function App() {
  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const saveRef = useRef<PlayerSave>(save);
  saveRef.current = save;

  const [screen, setScreen] = useState<AppScreen>('LOBBY');
  const [modal, setModal] = useState<ActiveModal>(null);
  const [shopTab, setShopTab] = useState<'offers' | 'energy' | 'coins' | 'powerups'>('offers');
  const [activeMode, setActiveMode] = useState<GameModeId>('infinity');
  const [runKey, setRunKey] = useState(0);

  // Automatic horizontal landscape mode on vertical phones (exact match to screenshots!)
  const [autoLandscape, setAutoLandscape] = useState(true);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    let orientTimer: number | null = null;
    const readSize = () => {
      const vv = window.visualViewport;
      const w = Math.max(window.innerWidth, vv ? Math.round(vv.width) : 0);
      const h = Math.max(window.innerHeight, vv ? Math.round(vv.height) : 0);
      setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    const onOrient = () => {
      readSize();
      if (orientTimer !== null) window.clearTimeout(orientTimer);
      orientTimer = window.setTimeout(readSize, 160);
    };
    window.addEventListener('resize', readSize);
    window.addEventListener('orientationchange', onOrient);
    window.visualViewport?.addEventListener('resize', readSize);
    return () => {
      window.removeEventListener('resize', readSize);
      window.removeEventListener('orientationchange', onOrient);
      window.visualViewport?.removeEventListener('resize', readSize);
      if (orientTimer !== null) window.clearTimeout(orientTimer);
    };
  }, []);

  const isPortrait = viewport.h > viewport.w;
  const isRotated = autoLandscape && isPortrait;
  const isRotatedRef = useRef(isRotated);
  isRotatedRef.current = isRotated;

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [offlinePerfSub, setOfflinePerfSub] = useState<PerfSubscribeFn | null>(null);
  const [onlinePerfSub, setOnlinePerfSub] = useState<PerfSubscribeFn | null>(null);
  const [paused, setPaused] = useState(false);
  const [inGameSettings, setInGameSettings] = useState(false);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [showRevive, setShowRevive] = useState(false);
  const [lastReplay, setLastReplay] = useState<ReplayRecording | null>(null);
  const [watchingReplay, setWatchingReplay] = useState(false);
  const [bannerToast, setBannerToast] = useState<string | null>(null);

  const [onlineStatus, setOnlineStatus] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  >('disconnected');
  const [onlineReconnect, setOnlineReconnect] = useState<{
    reconnecting: boolean;
    attempt: number;
  }>({ reconnecting: false, attempt: 0 });
  const [onlineTotal, setOnlineTotal] = useState(1);
  const [onlineLobby, setOnlineLobby] = useState<OnlineLobbyState | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineSelfId, setOnlineSelfId] = useState('');
  const [onlineMatchKey, setOnlineMatchKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<WormsGameEngine | null>(null);
  const onlineCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onlineMinimapRef = useRef<HTMLCanvasElement | null>(null);
  const onlineClientRef = useRef<OnlineClient | null>(null);
  const onlineRendererRef = useRef<OnlineArenaRenderer | null>(null);
  const onlinePingRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const runAwardedRef = useRef(false);

  const flashToast = useCallback((msg: string) => {
    setBannerToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setBannerToast(null), 2200);
  }, []);

  // Sync rotation state with live engines
  useEffect(() => {
    engineRef.current?.setRotated(isRotated);
    onlineRendererRef.current?.setRotated(isRotated);
  }, [isRotated]);

  // Sync audio/haptics/engine immediately; debounce synchronous localStorage writes during active gameplay
  // to prevent 15-60ms main-thread flash I/O stalls on entry-level Android phones.
  const persistTimerRef = useRef<number | null>(null);
  useEffect(() => {
    soundEngine.setVolumes(save.settings.musicVolume, save.settings.soundVolume);
    haptics.setEnabled(save.settings.vibrationEnabled !== false);
    engineRef.current?.updateSaveReference(save);

    const inMatch = screen === 'PLAYING' || screen === 'ONLINE_PLAYING';
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    if (inMatch) {
      persistTimerRef.current = window.setTimeout(() => {
        persistTimerRef.current = null;
        persistSave(saveRef.current);
      }, 1500);
    } else {
      persistSave(save);
    }
  }, [save, screen]);

  useEffect(() => {
    const flush = () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      persistSave(saveRef.current);
    };
    const onVis = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
      flush();
    };
  }, []);

  // Keep minimap canvas synced when HUD mounts or layout flips
  useEffect(() => {
    if (screen === 'PLAYING' && engineRef.current) {
      engineRef.current.setMinimapCanvas(minimapRef.current);
    }
    if (screen === 'ONLINE_PLAYING' && onlineRendererRef.current) {
      onlineRendererRef.current.setMinimapCanvas(onlineMinimapRef.current);
    }
  }, [
    screen,
    runKey,
    onlineMatchKey,
    save.settings.minimapPos,
    save.settings.minimapSize,
    save.settings.showInterface,
  ]);

  const tryNativeLandscape = useCallback(() => {
    try {
      const el = document.documentElement;
      if (el.requestFullscreen && !document.fullscreenElement) {
        el.requestFullscreen().catch(() => {});
      }
      const orientation = window.screen?.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation?.lock) {
        orientation.lock('landscape').catch(() => {});
      }
    } catch {
      // Ignore if restricted by iframe/browser
    }
  }, []);

  const handleToggleOrientation = useCallback(() => {
    soundEngine.playClick();
    if (isPortrait) {
      tryNativeLandscape();
      setAutoLandscape((prev) => {
        const next = !prev;
        flashToast(next ? 'Landscape mode ON' : 'Portrait mode ON');
        return next;
      });
    } else {
      tryNativeLandscape();
      flashToast('Landscape fullscreen ready');
    }
  }, [isPortrait, tryNativeLandscape, flashToast]);

  const awardSummaryRewards = useCallback(
    (summary: RunSummary) => {
      if (runAwardedRef.current) return;
      runAwardedRef.current = true;
      const isBonusMode = summary.mode === 'treasure' || summary.mode === 'goldrush';
      const coinReward = summary.coinsCollected + (isBonusMode ? summary.totalBonusCoins : 0);

      let completedTitle: string | null = null;
      setSave((prev) => {
        const { level, xp } = applyXpGain(prev, summary.xpEarned);
        const isOnline = summary.mode === 'online';
        const { next: dailyMissions, newlyCompleted } = applyDailyMissionDelta(
          prev.dailyMissions,
          {
            surviveSec: summary.lifetimeSec,
            maxMass: summary.mass,
            games: 1,
            coins: isOnline ? summary.coinsCollected : 0,
            kills: isOnline ? summary.defeated : 0,
          }
        );
        if (newlyCompleted.length > 0) completedTitle = newlyCompleted[0].title;
        return {
          ...prev,
          level,
          xp,
          coins: prev.coins + coinReward,
          dailyMissions,
          stats: {
            ...prev.stats,
            bestScore: Math.max(prev.stats.bestScore, summary.mass),
            bestSurvivalSec: Math.max(prev.stats.bestSurvivalSec, summary.lifetimeSec),
            gamesPlayed: prev.stats.gamesPlayed + 1,
            totalPlaySec: prev.stats.totalPlaySec + summary.lifetimeSec,
            wormsDefeated: prev.stats.wormsDefeated + (isOnline ? summary.defeated : 0),
            totalCoinsCollected:
              prev.stats.totalCoinsCollected + (isOnline ? summary.coinsCollected : 0),
          },
        };
      });
      if (completedTitle) {
        flashToast(`Daily Mission complete: ${completedTitle}!`);
      }
    },
    [flashToast]
  );

  // Mount / destroy isolated 60fps Canvas engine cleanly
  useEffect(() => {
    if (screen !== 'PLAYING' || !canvasRef.current) return;

    runAwardedRef.current = false;
    setPaused(false);
    setInGameSettings(false);
    setRunSummary(null);
    setShowRevive(false);
    setLastReplay(null);
    setWatchingReplay(false);
    setHud(INITIAL_HUD);

    const engine = new WormsGameEngine(
      canvasRef.current,
      saveRef.current,
      activeMode,
      {
        onHudUpdate: (snap) => setHud(snap),
        onRunEnded: (summary) => {
          setLastReplay(engine.exportReplay());
          setRunSummary(summary);
          if (summary.canRevive) {
            setShowRevive(true);
          } else {
            setShowRevive(false);
            awardSummaryRewards(summary);
          }
        },
        onConsumeQuickPotion: (type) => {
          setSave((prev) => {
            const { next: dailyMissions } = applyDailyMissionDelta(prev.dailyMissions, {
              potions: 1,
            });
            return {
              ...prev,
              dailyMissions,
              inventory: {
                ...prev.inventory,
                [type]: Math.max(0, prev.inventory[type] - 1),
              },
              stats: {
                ...prev.stats,
                potionsUsed: prev.stats.potionsUsed + 1,
              },
            };
          });
        },
        onStatIncrement: (delta) => {
          let completedTitle: string | null = null;
          setSave((prev) => {
            const { next: dailyMissions, newlyCompleted } = applyDailyMissionDelta(
              prev.dailyMissions,
              {
                food: delta.food,
                coins: delta.coins,
                potions: delta.potions,
                kills: delta.kills,
                chests: delta.chests,
              }
            );
            if (newlyCompleted.length > 0) completedTitle = newlyCompleted[0].title;
            return {
              ...prev,
              dailyMissions,
              stats: {
                ...prev.stats,
                totalFoodEaten: prev.stats.totalFoodEaten + (delta.food || 0),
                totalCoinsCollected: prev.stats.totalCoinsCollected + (delta.coins || 0),
                chestsOpened: prev.stats.chestsOpened + (delta.chests || 0),
                potionsUsed: prev.stats.potionsUsed + (delta.potions || 0),
                wormsDefeated: prev.stats.wormsDefeated + (delta.kills || 0),
              },
            };
          });
          if (completedTitle) {
            flashToast(`Daily Mission complete: ${completedTitle}!`);
          }
        },
      },
      isRotatedRef.current
    );

    engine.setMinimapCanvas(minimapRef.current);
    engineRef.current = engine;
    setOfflinePerfSub(
      () => (listener: (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void) =>
        engine.subscribePerf(listener)
    );
    engine.start();
    soundEngine.startMusic();

    return () => {
      setOfflinePerfSub(null);
      engine.destroy();
      engineRef.current = null;
    };
  }, [screen, activeMode, runKey, awardSummaryRewards, flashToast]);

  // Cleanly disconnect WebSocket when leaving online screens or unmounting
  const disconnectOnline = useCallback(() => {
    onlineRendererRef.current?.destroy();
    onlineRendererRef.current = null;
    onlineClientRef.current?.disconnect();
    onlineClientRef.current = null;
    setOnlineLobby(null);
    setOnlineError(null);
    setOnlineStatus('disconnected');
    setOnlineReconnect({ reconnecting: false, attempt: 0 });
  }, []);

  useEffect(() => {
    return () => {
      onlineRendererRef.current?.destroy();
      onlineClientRef.current?.disconnect();
    };
  }, []);

  const ensureOnlineClient = useCallback(() => {
    if (onlineClientRef.current) return onlineClientRef.current;
    const client = new OnlineClient();
    client.setCallbacks({
      onStatusChange: (st) => setOnlineStatus(st),
      onReconnectChange: (info) =>
        setOnlineReconnect({ reconnecting: info.reconnecting, attempt: info.attempt }),
      onOnlineCount: (cnt) => setOnlineTotal(cnt),
      onPing: (ms) => {
        onlinePingRef.current = ms;
        onlineRendererRef.current?.setPingMs(ms);
      },
      onLobbyState: (st) => {
        setOnlineError(null);
        setOnlineLobby(st);
        setOnlineSelfId(st.selfId);
      },
      onMatchStarted: (info) => {
        runAwardedRef.current = false;
        setOnlineError(null);
        setRunSummary(null);
        setShowRevive(false);
        setLastReplay(null);
        setWatchingReplay(false);
        setPaused(false);
        setInGameSettings(false);
        setOnlineSelfId(info.selfId);
        setActiveMode('online');
        setHud({
          ...INITIAL_HUD,
          totalInArena: info.playerCount,
          rank: info.playerCount,
          timeRemainingSec: info.durationSec,
        });
        setScreen('ONLINE_PLAYING');
        setOnlineMatchKey((k) => k + 1);
      },
      onMatchRejoined: (info) => {
        setOnlineError(null);
        setOnlineSelfId(info.selfId);
        setOnlineReconnect({ reconnecting: false, attempt: 0 });
        if (info.alive) {
          flashToast('Reconnected to match!');
        }
      },
      onRejoinFailed: (msg) => {
        setOnlineReconnect({ reconnecting: false, attempt: 0 });
        setOnlineError(msg);
        flashToast(msg);
      },
      onSnapshot: (snap) => {
        onlineRendererRef.current?.pushSnapshot(snap);
      },
      onResult: (summary) => {
        if (!summary.isTimeUp) haptics.collision();
        setLastReplay(onlineRendererRef.current?.exportReplay() ?? null);
        setRunSummary(summary);
        setShowRevive(false);
        awardSummaryRewards(summary);
      },
      onError: (msg) => {
        setOnlineError(msg);
        flashToast(msg);
      },
    });
    onlineClientRef.current = client;
    client.connect();
    return client;
  }, [awardSummaryRewards, flashToast]);

  const openOnlineLobby = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playClick();
    setModal(null);
    setRunSummary(null);
    setPaused(false);
    setOnlineError(null);
    setScreen('ONLINE_LOBBY');
    ensureOnlineClient();
  }, [ensureOnlineClient]);

  // Mount / destroy live interpolated OnlineArenaRenderer during ONLINE_PLAYING
  useEffect(() => {
    if (screen !== 'ONLINE_PLAYING' || !onlineCanvasRef.current) return;
    const client = onlineClientRef.current;
    if (!client) return;

    const renderer = new OnlineArenaRenderer(
      onlineCanvasRef.current,
      saveRef.current,
      onlineSelfId || client.getSelfId(),
      isRotatedRef.current,
      (angle, boosting) => client.sendInput(angle, boosting),
      (snap) => setHud(snap)
    );
    renderer.setMinimapCanvas(onlineMinimapRef.current);
    renderer.setPingMs(onlinePingRef.current);
    onlineRendererRef.current = renderer;
    setOnlinePerfSub(
      () => (listener: (fps: number, pingMs: number | null, frameTimeMs?: number, cpuPct?: number) => void) =>
        renderer.subscribePerf(listener)
    );
    renderer.start();
    soundEngine.startMusic();

    return () => {
      setOnlinePerfSub(null);
      renderer.destroy();
      onlineRendererRef.current = null;
    };
  }, [screen, onlineMatchKey, onlineSelfId]);

  const startMode = useCallback(
    (modeId: GameModeId) => {
      if (modeId === 'online') {
        openOnlineLobby();
        return;
      }
      soundEngine.unlock();
      soundEngine.playClick();
      const def = GAME_MODES.find((m) => m.id === modeId) ?? GAME_MODES[0];
      if (def.appleCost > 0) {
        if (saveRef.current.apples < def.appleCost) {
          flashToast('Not enough apples! Claim a free refill in Shop.');
          setShopTab('energy');
          setModal('SHOP');
          return;
        }
        setSave((prev) => ({
          ...prev,
          apples: Math.max(0, prev.apples - def.appleCost),
          lastAppleTime: prev.apples >= prev.maxApples ? Date.now() : prev.lastAppleTime,
        }));
      }
      setActiveMode(modeId);
      setModal(null);
      setScreen('PLAYING');
      setRunKey((k) => k + 1);
    },
    [flashToast, openOnlineLobby]
  );

  // Global keyboard shortcuts (Enter/Space on lobby, Esc to pause/close modals)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Escape') {
        if (watchingReplay) {
          setWatchingReplay(false);
        } else if (screen === 'PLAYING') {
          if (inGameSettings) {
            setInGameSettings(false);
          } else if (!runSummary) {
            setPaused((p) => {
              const next = !p;
              engineRef.current?.setPaused(next);
              return next;
            });
          }
        } else if (screen === 'ONLINE_PLAYING') {
          if (inGameSettings) {
            setInGameSettings(false);
          } else if (!runSummary) {
            setPaused((p) => !p);
          }
        } else if (screen === 'ONLINE_LOBBY') {
          if (onlineLobby) {
            onlineClientRef.current?.leaveRoom();
            setOnlineLobby(null);
          } else {
            disconnectOnline();
            setScreen('LOBBY');
          }
        } else if (modal) {
          setModal(null);
        }
      } else if ((e.code === 'Enter' || e.code === 'Space') && screen === 'LOBBY' && !modal) {
        e.preventDefault();
        startMode('infinity');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    screen,
    modal,
    inGameSettings,
    runSummary,
    watchingReplay,
    onlineLobby,
    disconnectOnline,
    startMode,
  ]);

  const handleShare = useCallback(() => {
    soundEngine.playClick();
    const text = `My best worm in কিরে ফকিন্নি, ডিম ? 🥹 is ${saveRef.current.stats.bestScore.toLocaleString()} mass! Can you beat me?`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => flashToast('Score copied to clipboard!'))
        .catch(() => flashToast('Score ready to share!'));
    } else {
      flashToast('Score ready to share!');
    }
  }, [flashToast]);

  const handleSkipRevive = useCallback(() => {
    setShowRevive(false);
    if (runSummary) {
      awardSummaryRewards(runSummary);
    }
  }, [runSummary, awardSummaryRewards]);

  const handleRevive = useCallback(() => {
    if (saveRef.current.coins < 250) return;
    setSave((prev) => ({ ...prev, coins: prev.coins - 250 }));
    setShowRevive(false);
    setRunSummary(null);
    engineRef.current?.revivePlayer();
  }, []);

  const unclaimedAchievements = useMemo(() => {
    // Skip scanning all 260 achievements during live gameplay (badge is only visible in Lobby)
    if (screen === 'PLAYING' || screen === 'ONLINE_PLAYING') return 0;
    const claimedSet = new Set(save.claimedAchievements);
    let count = 0;
    for (let i = 0; i < ACHIEVEMENTS.length; i++) {
      const a = ACHIEVEMENTS[i];
      if (!claimedSet.has(a.id) && a.getValue(save) >= a.target) count++;
    }
    return count;
  }, [save, screen]);

  const claimableDailyMissions = useMemo(
    () => countClaimableDailyMissions(save.dailyMissions),
    [save.dailyMissions]
  );

  const hasFreeChest = Date.now() >= save.lastFreeChestTime + FREE_CHEST_CD;

  const stageStyle: React.CSSProperties = isRotated
    ? {
        position: 'fixed',
        top: 0,
        left: `${viewport.w}px`,
        width: `${viewport.h}px`,
        height: `${viewport.w}px`,
        transform: 'rotate(90deg)',
        transformOrigin: 'top left',
      }
    : {
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
      };

  return (
    <div className="fixed inset-0 bg-[#0d1542] overflow-hidden">
      <div style={stageStyle} className="overflow-hidden bg-[#121c54]">
        {/* LOBBY SCREEN */}
        {screen === 'LOBBY' && (
          <LobbyScreen
            save={save}
            paused={modal !== null}
            isRotated={isRotated}
            onToggleOrientation={handleToggleOrientation}
            onOpenModal={(m) => {
              soundEngine.unlock();
              soundEngine.playClick();
              setModal(m);
            }}
            onOpenShopTab={(tab) => {
              soundEngine.unlock();
              soundEngine.playClick();
              setShopTab(tab);
              setModal('SHOP');
            }}
            onQuickPlay={() => startMode('infinity')}
            onOpenOnline={openOnlineLobby}
            onShare={handleShare}
            unclaimedAchievements={unclaimedAchievements}
            claimableDailyMissions={claimableDailyMissions}
            hasFreeChest={hasFreeChest}
          />
        )}

        {/* ONLINE 10-PLAYER WAITING LOBBY */}
        {screen === 'ONLINE_LOBBY' && (
          <OnlineLobbyScreen
            save={save}
            status={onlineStatus}
            onlineTotal={onlineTotal}
            lobby={onlineLobby}
            errorMsg={onlineError}
            onQuickJoin={() => {
              soundEngine.playClick();
              ensureOnlineClient().quickJoin(saveRef.current);
            }}
            onCreateRoom={() => {
              soundEngine.playClick();
              ensureOnlineClient().createRoom(saveRef.current);
            }}
            onJoinCode={(code) => {
              soundEngine.playClick();
              ensureOnlineClient().joinRoom(code, saveRef.current);
            }}
            onToggleReady={(ready) => {
              soundEngine.playClick();
              ensureOnlineClient().setReady(ready);
            }}
            onStartNow={(fillBots) => {
              soundEngine.playClick();
              ensureOnlineClient().startNow(fillBots);
            }}
            onLeaveRoom={() => {
              soundEngine.playClick();
              onlineClientRef.current?.leaveRoom();
              setOnlineLobby(null);
            }}
            onBackToMain={() => {
              soundEngine.playClick();
              disconnectOnline();
              setScreen('LOBBY');
              soundEngine.stopMusic();
            }}
            onCopyCode={(code) => {
              soundEngine.playClick();
              if (navigator.clipboard?.writeText) {
                navigator.clipboard
                  .writeText(code)
                  .then(() => flashToast(`Room code ${code} copied!`))
                  .catch(() => flashToast(`Room code: ${code}`));
              } else {
                flashToast(`Room code: ${code}`);
              }
            }}
          />
        )}

        {/* LIVE ONLINE 10-PLAYER ARENA */}
        {screen === 'ONLINE_PLAYING' && (
          <div className="relative w-full h-full overflow-hidden select-none">
            <canvas
              ref={onlineCanvasRef}
              className="block w-full h-full cursor-crosshair touch-none"
            />

            <GameHUD
              hud={hud}
              mode="online"
              matchKey={onlineMatchKey}
              nickname={save.nickname}
              settings={save.settings}
              isRotated={isRotated}
              inventory={{ magnet: 0, speed: 0, zoom: 0 }}
              minimapRef={onlineMinimapRef}
              subscribePerf={onlinePerfSub}
              reconnecting={onlineReconnect.reconnecting || onlineStatus === 'reconnecting'}
              reconnectAttempt={onlineReconnect.attempt}
              onTogglePerfGraph={() =>
                setSave((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, showPerfGraph: !prev.settings.showPerfGraph },
                }))
              }
              onUsePotion={() => flashToast('Potions are disabled in fair 10P Online matches!')}
              onPause={() => {
                soundEngine.playClick();
                setPaused(true);
              }}
              onJoystickVector={(nx, ny, active) =>
                onlineRendererRef.current?.setJoystickVector(nx, ny, active)
              }
              onTouchBoost={(active) => onlineRendererRef.current?.setTouchBoost(active)}
              onTriggerEmote={() => onlineClientRef.current?.sendEmote(saveRef.current.emote)}
            />

            {paused && !inGameSettings && !runSummary && (
              <PauseModal
                onResume={() => {
                  soundEngine.playClick();
                  setPaused(false);
                }}
                onRestart={() => {
                  soundEngine.playClick();
                  setPaused(false);
                  onlineClientRef.current?.leaveRoom();
                  setOnlineLobby(null);
                  setScreen('ONLINE_LOBBY');
                  soundEngine.stopMusic();
                }}
                onSettings={() => {
                  soundEngine.playClick();
                  setInGameSettings(true);
                }}
                onHome={() => {
                  soundEngine.playClick();
                  disconnectOnline();
                  setScreen('LOBBY');
                  soundEngine.stopMusic();
                }}
              />
            )}

            {inGameSettings && (
              <SettingsModal
                save={save}
                autoLandscape={autoLandscape}
                isRotated={isRotated}
                onToggleAutoLandscape={() => setAutoLandscape((v) => !v)}
                onUpdateSettings={(patch: Partial<GameSettings>) =>
                  setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
                }
                onClose={() => {
                  soundEngine.playClick();
                  setInGameSettings(false);
                }}
              />
            )}

            {runSummary && !watchingReplay && (
              <ResultModal
                summary={runSummary}
                lang={save.settings.language}
                hasReplay={Boolean(lastReplay)}
                onWatchReplay={() => {
                  soundEngine.playClick();
                  setWatchingReplay(true);
                }}
                onRestart={() => {
                  soundEngine.playClick();
                  setRunSummary(null);
                  setLastReplay(null);
                  setWatchingReplay(false);
                  onlineClientRef.current?.leaveRoom();
                  setOnlineLobby(null);
                  setScreen('ONLINE_LOBBY');
                  soundEngine.stopMusic();
                }}
                onHome={() => {
                  soundEngine.playClick();
                  setRunSummary(null);
                  setLastReplay(null);
                  setWatchingReplay(false);
                  disconnectOnline();
                  setScreen('LOBBY');
                  soundEngine.stopMusic();
                }}
                onShare={handleShare}
              />
            )}

            {watchingReplay && lastReplay && (
              <ReplayModal
                recording={lastReplay}
                isRotated={isRotated}
                onClose={() => {
                  soundEngine.playClick();
                  setWatchingReplay(false);
                }}
              />
            )}
          </div>
        )}

        {/* ACTIVE GAME VIEWPORT (Isolated Canvas) */}
        {screen === 'PLAYING' && (
          <div className="relative w-full h-full overflow-hidden select-none">
            <canvas
              key={`${activeMode}_${runKey}`}
              ref={canvasRef}
              className="block w-full h-full cursor-crosshair touch-none"
            />

            <GameHUD
              hud={hud}
              mode={activeMode}
              matchKey={runKey}
              activeAbility={getSkinById(save.selectedSkinId).ability}
              nickname={save.nickname}
              settings={save.settings}
              isRotated={isRotated}
              inventory={save.inventory}
              minimapRef={minimapRef}
              subscribePerf={offlinePerfSub}
              onTogglePerfGraph={() =>
                setSave((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, showPerfGraph: !prev.settings.showPerfGraph },
                }))
              }
              onTriggerDash={() => engineRef.current?.triggerDash()}
              onUsePotion={(type) => engineRef.current?.activateQuickPotion(type)}
              onPause={() => {
                soundEngine.playClick();
                setPaused(true);
                engineRef.current?.setPaused(true);
              }}
              onJoystickVector={(nx, ny, active) =>
                engineRef.current?.setJoystickVector(nx, ny, active)
              }
              onTouchBoost={(active) => engineRef.current?.setTouchBoost(active)}
              onTriggerEmote={() => engineRef.current?.triggerEmote()}
            />

            {paused && !inGameSettings && !runSummary && (
              <PauseModal
                onResume={() => {
                  soundEngine.playClick();
                  setPaused(false);
                  engineRef.current?.setPaused(false);
                }}
                onRestart={() => startMode(activeMode)}
                onSettings={() => {
                  soundEngine.playClick();
                  setInGameSettings(true);
                }}
                onHome={() => {
                  soundEngine.playClick();
                  setScreen('LOBBY');
                  soundEngine.stopMusic();
                }}
              />
            )}

            {inGameSettings && (
              <SettingsModal
                save={save}
                autoLandscape={autoLandscape}
                isRotated={isRotated}
                onToggleAutoLandscape={() => setAutoLandscape((v) => !v)}
                onUpdateSettings={(patch: Partial<GameSettings>) =>
                  setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
                }
                onClose={() => {
                  soundEngine.playClick();
                  setInGameSettings(false);
                }}
              />
            )}

            {runSummary && showRevive && (
              <LastChanceModal
                summary={runSummary}
                playerCoins={save.coins}
                lang={save.settings.language}
                onRevive={handleRevive}
                onSkip={handleSkipRevive}
              />
            )}

            {runSummary && !showRevive && !watchingReplay && (
              <ResultModal
                summary={runSummary}
                lang={save.settings.language}
                hasReplay={Boolean(lastReplay)}
                onWatchReplay={() => {
                  soundEngine.playClick();
                  setWatchingReplay(true);
                }}
                onRestart={() => {
                  setLastReplay(null);
                  setWatchingReplay(false);
                  startMode(activeMode);
                }}
                onHome={() => {
                  soundEngine.playClick();
                  setLastReplay(null);
                  setWatchingReplay(false);
                  setScreen('LOBBY');
                  soundEngine.stopMusic();
                }}
                onShare={handleShare}
              />
            )}

            {watchingReplay && lastReplay && (
              <ReplayModal
                recording={lastReplay}
                isRotated={isRotated}
                onClose={() => {
                  soundEngine.playClick();
                  setWatchingReplay(false);
                }}
              />
            )}
          </div>
        )}

        {/* LOBBY MODALS */}
        {screen === 'LOBBY' && modal === 'MODES' && (
          <ModeSelectModal
            apples={save.apples}
            lang={save.settings.language}
            onSelectMode={startMode}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'WORKSHOP' && (
          <WorkshopModal
            save={save}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
            onOpenCoinsShop={() => {
              soundEngine.playClick();
              setShopTab('coins');
              setModal('SHOP');
            }}
            onSelectSkin={(skinId) => {
              soundEngine.playClick();
              setSave((prev) => ({ ...prev, selectedSkinId: skinId }));
            }}
            onBuySkin={(skinId) => {
              const skin = getSkinById(skinId);
              if (save.coins < skin.price || save.level < skin.requiredLevel) return;
              soundEngine.playChest();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - skin.price,
                ownedSkinIds: prev.ownedSkinIds.includes(skinId)
                  ? prev.ownedSkinIds
                  : [...prev.ownedSkinIds, skinId],
                skinLevels: {
                  ...prev.skinLevels,
                  [skinId]: prev.skinLevels[skinId] || 1,
                },
                selectedSkinId: skinId,
              }));
              flashToast(`Unlocked ${skin.name}!`);
            }}
            onUpgradeSkin={(skinId) => {
              const skin = getSkinById(skinId);
              const curLv = save.skinLevels[skinId] || 1;
              if (curLv >= MAX_SKIN_LEVEL) return;
              const cost = getSkinUpgradeCost(skin.rarity, curLv);
              if (save.coins < cost) {
                flashToast('Not enough coins for upgrade!');
                return;
              }
              soundEngine.playPotion();
              const nextLv = curLv + 1;
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - cost,
                skinLevels: { ...prev.skinLevels, [skinId]: nextLv },
              }));
              flashToast(`${skin.name} upgraded to Lv.${nextLv}!`);
            }}
            onToggleFavorite={(skinId) => {
              soundEngine.playClick();
              setSave((prev) => {
                const exists = prev.favoriteSkinIds.includes(skinId);
                return {
                  ...prev,
                  favoriteSkinIds: exists
                    ? prev.favoriteSkinIds.filter((id) => id !== skinId)
                    : [...prev.favoriteSkinIds, skinId],
                };
              });
            }}
            onUpgradePotion={(type: PotionType) => {
              const lvl = save.potionLevels[type] || 0;
              if (lvl >= 7) return;
              const cost = POTION_INFO[type].upgradeCostBase * (lvl + 1);
              if (save.coins < cost) return;
              soundEngine.playPotion();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - cost,
                potionLevels: { ...prev.potionLevels, [type]: lvl + 1 },
              }));
              flashToast(`${POTION_INFO[type].name} upgraded (+2s)!`);
            }}
            onUpdateCustom={(patch: Partial<CustomAppearance>) => {
              soundEngine.playClick();
              setSave((prev) => ({
                ...prev,
                customAppearance: { ...prev.customAppearance, ...patch },
              }));
            }}
            onUnlockCustomItems={(keys, totalCost, patch) => {
              const cost = Math.max(0, Math.round(totalCost));
              if (saveRef.current.coins < cost) {
                flashToast('Not enough coins to unlock!');
                return false;
              }
              soundEngine.playChest();
              setSave((prev) => {
                if (prev.coins < cost) return prev;
                const unlocked = new Set(prev.unlockedCustomItems || []);
                for (const k of keys) unlocked.add(k);
                return {
                  ...prev,
                  coins: prev.coins - cost,
                  unlockedCustomItems: Array.from(unlocked),
                  selectedSkinId: patch?.selectSkinId ?? prev.selectedSkinId,
                  customAppearance: patch?.custom
                    ? { ...prev.customAppearance, ...patch.custom }
                    : prev.customAppearance,
                  arenaTheme: patch?.arenaTheme ?? prev.arenaTheme,
                  foodTheme: patch?.foodTheme ?? prev.foodTheme,
                  emote: patch?.emote ?? prev.emote,
                };
              });
              flashToast(
                patch?.label
                  ? `Unlocked ${patch.label}! Free forever.`
                  : 'Customization unlocked! Free forever.'
              );
              return true;
            }}
            onUpdateArenaTheme={(arenaTheme: ArenaThemeId) => {
              soundEngine.playClick();
              setSave((prev) => ({ ...prev, arenaTheme }));
            }}
            onUpdateFoodTheme={(foodTheme: FoodThemeId) => {
              soundEngine.playClick();
              setSave((prev) => ({ ...prev, foodTheme }));
            }}
            onUpdateEmote={(emote: EmoteId) => {
              soundEngine.playClick();
              setSave((prev) => ({ ...prev, emote }));
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'SHOP' && (
          <ShopModal
            save={save}
            initialTab={shopTab}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
            onClaimFreeChest={() => {
              const keys: Array<'magnet' | 'speed' | 'zoom'> = ['magnet', 'speed', 'zoom'];
              const bonus = keys[Math.floor(Math.random() * keys.length)];
              soundEngine.playChest();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins + 250,
                lastFreeChestTime: Date.now(),
                inventory: { ...prev.inventory, [bonus]: prev.inventory[bonus] + 1 },
              }));
              flashToast(`+250 Coins & +1 ${POTION_INFO[bonus].name} Potion!`);
            }}
            onClaimFreeCoins={() => {
              soundEngine.playCoin();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins + 300,
                lastFreeCoinsTime: Date.now(),
              }));
              flashToast('+300 Free Coins collected!');
            }}
            onClaimFreeApples={() => {
              soundEngine.playEat(true);
              setSave((prev) => ({
                ...prev,
                apples: prev.apples + 10,
                lastFreeApplesTime: Date.now(),
              }));
              flashToast('+10 Apples added!');
            }}
            onBuyApplesWithCoins={(apples, cost) => {
              if (save.coins < cost) return;
              soundEngine.playCoin();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - cost,
                apples: prev.apples + apples,
              }));
              flashToast(`+${apples} Apples purchased!`);
            }}
            onBuyPotion={(type, qty) => {
              const cost = POTION_INFO[type].shopPrice * qty;
              if (save.coins < cost) return;
              soundEngine.playPotion();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - cost,
                inventory: { ...prev.inventory, [type]: prev.inventory[type] + qty },
              }));
              flashToast(`+${qty} ${POTION_INFO[type].name} added!`);
            }}
            onBuyBundle={() => {
              if (save.coins < 750) return;
              soundEngine.playChest();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins - 750,
                inventory: {
                  magnet: prev.inventory.magnet + 1,
                  speed: prev.inventory.speed + 1,
                  zoom: prev.inventory.zoom + 1,
                },
              }));
              flashToast('Potion bundle added (+1 Magnet, Speed, Zoom)!');
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'PROFILE' && (
          <ProfileModal
            save={save}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
            onUpdateNickname={(nickname) => setSave((prev) => ({ ...prev, nickname }))}
            onUpdateProfile={(patch) => setSave((prev) => ({ ...prev, ...patch }))}
            onClaimAchievement={(id) => {
              const ach = ACHIEVEMENTS.find((a) => a.id === id);
              if (!ach || save.claimedAchievements.includes(id)) return;
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins + ach.reward,
                claimedAchievements: [...prev.claimedAchievements, id],
              }));
              flashToast(`Achievement unlocked! +${ach.reward} coins`);
            }}
            onClaimAllAchievements={() => {
              const claimedSet = new Set(save.claimedAchievements);
              const ready = ACHIEVEMENTS.filter(
                (a) => !claimedSet.has(a.id) && a.getValue(save) >= a.target
              );
              if (ready.length === 0) return;
              const totalCoins = ready.reduce((sum, a) => sum + a.reward, 0);
              const newIds = ready.map((a) => a.id);
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins + totalCoins,
                claimedAchievements: [...prev.claimedAchievements, ...newIds],
              }));
              flashToast(`Claimed ${ready.length} achievements! +${totalCoins.toLocaleString()} coins`);
            }}
            onResetSave={() => {
              soundEngine.playClick();
              setSave(resetSave());
              flashToast('Progress reset');
            }}
            onShare={handleShare}
          />
        )}

        {screen === 'LOBBY' && modal === 'LEADERBOARD' && (
          <LeaderboardModal
            save={save}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'DAILY_MISSIONS' && (
          <DailyMissionsModal
            save={save}
            onClaimMission={(missionId) => {
              const fresh = ensureFreshDailyMissions(save.dailyMissions);
              const target = fresh.missions.find((m) => m.id === missionId);
              if (!target || target.claimed || target.progress < target.target) return;
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => {
                const cur = ensureFreshDailyMissions(prev.dailyMissions);
                return {
                  ...prev,
                  coins: prev.coins + target.reward,
                  dailyMissions: {
                    ...cur,
                    missions: cur.missions.map((m) =>
                      m.id === missionId ? { ...m, claimed: true } : m
                    ),
                  },
                };
              });
              flashToast(`Daily Quest reward: +${target.reward} coins!`);
            }}
            onClaimAllMissions={() => {
              const fresh = ensureFreshDailyMissions(save.dailyMissions);
              const ready = fresh.missions.filter((m) => !m.claimed && m.progress >= m.target);
              if (ready.length === 0) return;
              const totalCoins = ready.reduce((sum, m) => sum + m.reward, 0);
              const readyIds = new Set(ready.map((m) => m.id));
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => {
                const cur = ensureFreshDailyMissions(prev.dailyMissions);
                return {
                  ...prev,
                  coins: prev.coins + totalCoins,
                  dailyMissions: {
                    ...cur,
                    missions: cur.missions.map((m) =>
                      readyIds.has(m.id) ? { ...m, claimed: true } : m
                    ),
                  },
                };
              });
              flashToast(`Claimed ${ready.length} quests! +${totalCoins} coins!`);
            }}
            onClaimMilestone={(count, reward) => {
              const fresh = ensureFreshDailyMissions(save.dailyMissions);
              const claimedCount = fresh.missions.filter((m) => m.claimed).length;
              const prevMs = fresh.claimedMilestones ?? [];
              const isAllClear = count === fresh.missions.length;
              if (
                claimedCount < count ||
                prevMs.includes(count) ||
                (isAllClear && fresh.bonusClaimed)
              ) {
                return;
              }
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => {
                const cur = ensureFreshDailyMissions(prev.dailyMissions);
                const list = cur.claimedMilestones ?? [];
                return {
                  ...prev,
                  coins: prev.coins + reward,
                  dailyMissions: {
                    ...cur,
                    bonusClaimed: isAllClear ? true : cur.bonusClaimed,
                    claimedMilestones: list.includes(count) ? list : [...list, count],
                  },
                };
              });
              flashToast(
                isAllClear
                  ? `All-Clear Bonus: +${DAILY_ALL_CLEAR_BONUS} coins!`
                  : `Milestone chest (${count} quests): +${reward} coins!`
              );
            }}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'DAILY_STREAK' && (
          <DailyStreakModal
            save={save}
            onClaim={() => {
              const result = claimDailyStreak(saveRef.current.dailyStreak);
              if (!result) return;
              soundEngine.playChest();
              haptics.reward();
              setSave((prev) => ({
                ...prev,
                coins: prev.coins + result.reward,
                dailyStreak: result.next,
              }));
              flashToast(`Day ${result.newStreak} streak claimed! +${result.reward.toLocaleString()} coins!`);
            }}
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
          />
        )}

        {screen === 'LOBBY' && modal === 'SETTINGS' && (
          <SettingsModal
            save={save}
            autoLandscape={autoLandscape}
            isRotated={isRotated}
            onToggleAutoLandscape={() => setAutoLandscape((v) => !v)}
            onUpdateSettings={(patch: Partial<GameSettings>) =>
              setSave((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }))
            }
            onClose={() => {
              soundEngine.playClick();
              setModal(null);
            }}
          />
        )}

        {/* Subtle transient toast feedback */}
        {bannerToast && (
          <div className="wz-tip-slide absolute top-3 left-1/2 -translate-x-1/2 z-[70] pointer-events-none bg-[#0b1b47]/95 border-2 border-[#ffe838] text-white text-xs sm:text-sm font-black px-4 py-1.5 rounded-xl shadow-xl whitespace-nowrap">
            {bannerToast}
          </div>
        )}
      </div>
    </div>
  );
}
