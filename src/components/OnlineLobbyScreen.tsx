import React, { useEffect, useState } from 'react';
import { getSkinById } from '../game/data';
import type {
  OnlineLobbyState,
  OnlineRoomSummary,
  PlayerSave,
  WormSkin,
} from '../game/types';
import { CloseOrangeButton, WormPreviewCanvas } from './Icons';

interface OnlineLobbyScreenProps {
  save: PlayerSave;
  status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  onlineTotal: number;
  lobby: OnlineLobbyState | null;
  errorMsg: string | null;
  onQuickJoin: () => void;
  onCreateRoom: () => void;
  onJoinCode: (code: string) => void;
  onToggleReady: (ready: boolean) => void;
  onStartNow: (fillBots: boolean) => void;
  onLeaveRoom: () => void;
  onBackToMain: () => void;
  onCopyCode: (code: string) => void;
}

export function OnlineLobbyScreen({
  save,
  status,
  onlineTotal,
  lobby,
  errorMsg,
  onQuickJoin,
  onCreateRoom,
  onJoinCode,
  onToggleReady,
  onStartNow,
  onLeaveRoom,
  onBackToMain,
  onCopyCode,
}: OnlineLobbyScreenProps) {
  const [joinCode, setJoinCode] = useState('');
  const [publicRooms, setPublicRooms] = useState<OnlineRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const fetchRooms = () => {
    setLoadingRooms(true);
    fetch('/api/rooms')
      .then((r) => (r.ok ? r.json() : { rooms: [] }))
      .then((d: { rooms?: OnlineRoomSummary[] }) => {
        setPublicRooms(Array.isArray(d.rooms) ? d.rooms : []);
      })
      .catch(() => {})
      .finally(() => setLoadingRooms(false));
  };

  useEffect(() => {
    if (lobby) return;
    fetchRooms();
    const id = window.setInterval(fetchRooms, 4500);
    return () => window.clearInterval(id);
  }, [lobby]);

  const selfPlayer = lobby?.players.find((p) => p.id === lobby.selfId);
  const isHost = Boolean(selfPlayer?.isHost);
  const isReady = Boolean(selfPlayer?.ready);
  const readyCount = lobby ? lobby.players.filter((p) => p.ready).length : 0;

  return (
    <div className="wz-modal-pop absolute inset-0 z-40 flex flex-col bg-[#142266] overflow-hidden">
      {/* Header */}
      <div className="wz-header-bg px-3 sm:px-6 py-2 flex items-center justify-between gap-2 border-b-4 border-[#5d98f2] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xl sm:text-2xl leading-none" aria-hidden="true">🌐</span>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-bold text-[#ffe838] wz-text-stroke leading-none truncate">
              {lobby ? `Waiting Lobby • ${lobby.roomCode}` : 'Online 10-Player Arena'}
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-[10px] sm:text-xs font-extrabold text-white/85">
              <span className="inline-flex items-center gap-1">
                <span
                  className={`w-2 h-2 rounded-full ${
                    status === 'connected'
                      ? 'bg-[#3eff55] wz-pulse-glow'
                      : status === 'connecting' || status === 'reconnecting'
                        ? 'bg-[#ffd838] animate-pulse'
                        : 'bg-[#ff4d5a]'
                  }`}
                />
                {status === 'connected'
                  ? `${Math.max(1, onlineTotal)} online`
                  : status === 'connecting'
                    ? 'Connecting...'
                    : status === 'reconnecting'
                      ? 'Reconnecting...'
                      : 'Disconnected'}
              </span>
              {lobby && (
                <span className="text-[#7cf3ff] tabular-nums">
                  • {lobby.players.length}/{lobby.maxPlayers} slots
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {lobby && (
            <button
              type="button"
              onClick={() => onCopyCode(lobby.roomCode)}
              className="wz-btn-blue px-2.5 sm:px-3.5 h-8 rounded-lg text-[11px] sm:text-xs font-black text-white cursor-pointer whitespace-nowrap"
            >
              📋 Copy {lobby.roomCode}
            </button>
          )}
          <CloseOrangeButton onClick={lobby ? onLeaveRoom : onBackToMain} />
        </div>
      </div>

      {/* Transient error notice */}
      {errorMsg && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded-lg bg-[#991b1b]/90 border border-[#fca5a5] text-xs font-extrabold text-white text-center">
          {errorMsg}
        </div>
      )}

      {/* Main Landscape Body */}
      <div className="flex-1 wz-diamond-bg p-2.5 sm:p-4 overflow-y-auto wz-scroll flex flex-col justify-between gap-2.5">
        {!lobby ? (
          /* ROOM FINDER / QUICK MATCH VIEW */
          <div className="grid grid-cols-12 gap-3 h-full max-w-5xl w-full mx-auto items-stretch">
            {/* Left column: Quick actions */}
            <div className="col-span-5 flex flex-col justify-between gap-2.5 rounded-2xl bg-[#0d1c52]/75 border-2 border-[#6ba6ff]/50 p-3">
              <div className="flex items-center gap-2.5 bg-black/25 rounded-xl p-2 border border-white/10">
                <WormPreviewCanvas
                  skin={getSkinById(save.selectedSkinId)}
                  custom={save.customAppearance}
                  mode="face"
                  width={48}
                  height={48}
                />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-[#ffe838] truncate">
                    {save.nickname}
                  </div>
                  <div className="text-[10px] font-bold text-white/80">
                    {getSkinById(save.selectedSkinId).name} • Lv.
                    {save.skinLevels[save.selectedSkinId] || 1}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={onQuickJoin}
                  className="wz-btn-battle wz-shimmer w-full h-11 sm:h-12 rounded-xl font-display text-base sm:text-lg font-bold text-white wz-text-stroke cursor-pointer"
                >
                  ⚡ Quick Match (10P)
                </button>
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="wz-btn-blue w-full h-9 sm:h-10 rounded-xl text-xs sm:text-sm font-black text-white wz-text-stroke cursor-pointer"
                >
                  ➕ Create Private Room
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = joinCode.trim().toUpperCase();
                  if (clean) onJoinCode(clean);
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Code (e.g. WZ-4K9A)"
                  maxLength={10}
                  className="flex-1 min-w-0 h-8 sm:h-9 px-2.5 rounded-lg bg-[#081236] border border-white/25 text-xs font-extrabold text-white placeholder:text-white/40 uppercase"
                />
                <button
                  type="submit"
                  className="wz-btn-orange px-3 h-8 sm:h-9 rounded-lg text-xs font-black text-white cursor-pointer shrink-0"
                >
                  Join
                </button>
              </form>
            </div>

            {/* Right column: Live public waiting rooms */}
            <div className="col-span-7 flex flex-col rounded-2xl bg-[#0d1c52]/75 border-2 border-[#6ba6ff]/50 p-3 min-h-0">
              <div className="flex items-center justify-between mb-2">
                <h2 className="font-display text-sm sm:text-base font-bold text-[#ffe838] wz-text-stroke">
                  Open 10-Player Rooms
                </h2>
                <button
                  type="button"
                  onClick={fetchRooms}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-black text-white cursor-pointer"
                >
                  {loadingRooms ? '...' : '↻ Refresh'}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto wz-scroll space-y-2 pr-1">
                {publicRooms.length === 0 ? (
                  <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center text-white/75 text-xs font-bold gap-1">
                    <span className="text-2xl">🏟️</span>
                    <span>No open waiting rooms yet.</span>
                    <span className="text-[11px] text-white/55">
                      Tap Quick Match or Create Room to open a new 10-player lobby!
                    </span>
                  </div>
                ) : (
                  publicRooms.map((r) => (
                    <div
                      key={r.roomCode}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#162d7a]/85 border border-white/15 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                          <span>{r.roomCode}</span>
                          {r.status === 'countdown' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#ff9d1c]/30 text-[#ffe838] text-[9px] font-black">
                              STARTING
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-white/75 truncate">
                          Host: {r.hostName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-black text-[#7cf3ff] tabular-nums">
                          {r.playerCount}/{r.maxPlayers}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJoinCode(r.roomCode)}
                          className="wz-btn-green px-3 h-7 rounded-lg text-[11px] font-black text-white cursor-pointer"
                        >
                          Join
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          /* ACTIVE 10-SLOT WAITING LOBBY */
          <>
            {lobby.status === 'countdown' && lobby.countdownSec !== null && (
              <div className="wz-upgrade-pop mx-auto px-5 py-1 rounded-xl bg-gradient-to-r from-[#ff7a00] via-[#ff2e63] to-[#ff7a00] border-2 border-[#fff3a6] text-xs sm:text-sm font-black text-white shadow-lg">
                🚀 Match starting in {lobby.countdownSec}s... Get ready!
              </div>
            )}

            <div className="grid grid-cols-5 gap-2 sm:gap-2.5 max-w-5xl w-full mx-auto flex-1 items-center">
              {Array.from({ length: lobby.maxPlayers }).map((_, idx) => {
                const p = lobby.players[idx];
                if (!p) {
                  return (
                    <div
                      key={`empty_${idx}`}
                      className="rounded-xl border-2 border-dashed border-white/20 bg-[#0a1742]/45 p-2 flex flex-col items-center justify-center min-h-[86px] sm:min-h-[108px] text-center"
                    >
                      <span className="text-base sm:text-lg opacity-40">⏳</span>
                      <span className="text-[9px] sm:text-[10px] font-bold text-white/45 mt-0.5">
                        Slot {idx + 1}
                      </span>
                    </div>
                  );
                }

                const isSelf = p.id === lobby.selfId;
                const previewSkin: WormSkin = {
                  ...getSkinById(p.skinId),
                  primary: p.primary,
                  secondary: p.secondary,
                  accent: p.accent,
                  pattern: p.pattern,
                  eyeStyle: p.eyeStyle,
                  mouthStyle: p.mouthStyle,
                  headAccessory: p.accessory,
                };

                return (
                  <div
                    key={p.id}
                    className={`relative rounded-xl p-1.5 sm:p-2 flex flex-col items-center justify-between min-h-[86px] sm:min-h-[108px] transition-transform ${
                      p.ready
                        ? 'bg-gradient-to-b from-[#1a4f9e] to-[#0f2f66] border-2 border-[#4dff52] shadow-[0_0_12px_rgba(77,255,82,0.28)]'
                        : 'bg-gradient-to-b from-[#1e3c87] to-[#112257] border-2 border-[#6ba6ff]/65'
                    } ${isSelf ? 'ring-2 ring-[#ffe838]' : ''}`}
                  >
                    <div className="w-full flex items-center justify-between text-[9px] font-black">
                      <span className="text-[#ffe838]">
                        {p.isHost ? '👑 HOST' : `★ Lv.${p.skinLevel}`}
                      </span>
                      {p.ready && <span className="text-[#5eff42]">READY</span>}
                    </div>

                    <WormPreviewCanvas skin={previewSkin} mode="face" width={46} height={46} />

                    <div className="w-full text-center text-[10px] sm:text-[11px] font-extrabold text-white truncate">
                      {p.name}
                      {isSelf ? ' (You)' : ''}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Controls Bar */}
            <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-2 bg-[#0b1847]/85 border border-white/15 rounded-xl px-3 py-2 shrink-0">
              <div className="text-[10px] sm:text-xs font-bold text-white/85">
                <span className="text-[#ffe838] font-black">
                  {readyCount}/{lobby.players.length} Ready
                </span>
                <span className="hidden sm:inline text-white/65 ml-2">
                  • Auto-starts when 2+ players are ready (or share code {lobby.roomCode})
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleReady(!isReady)}
                  className={`px-4 h-9 rounded-xl text-xs sm:text-sm font-black text-white cursor-pointer ${
                    isReady ? 'wz-btn-orange' : 'wz-btn-blue'
                  }`}
                >
                  {isReady ? '✓ Ready!' : 'Mark Ready'}
                </button>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => onStartNow(true)}
                    className="wz-btn-green wz-shimmer px-4 h-9 rounded-xl text-xs sm:text-sm font-black text-white wz-text-stroke cursor-pointer"
                  >
                    ▶ Start 10P Match
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
