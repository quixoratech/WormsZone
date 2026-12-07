import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// --- Server-authoritative 10-player match configuration ---
const MAX_ROOM_PLAYERS = 10;
const WORLD_SIZE = 3000;
const HALF_WORLD = WORLD_SIZE / 2;
const MATCH_DURATION_SEC = 240;
const TICK_HZ = 20;
const TICK_DT = 1 / TICK_HZ;
const BASE_SPEED = 144;
const BOOST_MULT = 1.88;
const MAX_TURN_SPEED = 5.15;
const TARGET_FOOD_COUNT = 220;
const TARGET_COIN_COUNT = 28;
const MAX_INPUT_PER_SEC = 45;
const RECONNECT_GRACE_MS = 25_000;

const VALID_PATTERNS = new Set([
  'solid',
  'stripe',
  'rings',
  'zigzag',
  'spots',
  'patchwork',
  'scales',
  'armor',
  'festive',
  'rainbow',
]);
const VALID_EYES = new Set(['classic', 'angry', 'cute', 'cool', 'wide']);
const VALID_MOUTHS = new Set(['oval', 'smile', 'fangs', 'tongue', 'grin']);
const VALID_ACCESSORIES = new Set([
  'none',
  'witch_hat',
  'goblin_cap',
  'bandana',
  'pirate_hat',
  'crown',
  'helmet',
  'halo',
  'goggles',
  'ears',
  'horns',
  'visor',
]);
const VALID_TRAILS = new Set([
  'default',
  'gold_spark',
  'neon_cyan',
  'plasma_pink',
  'emerald_mist',
  'fire_ember',
  'rainbow_flux',
]);
const VALID_EMOTES = new Set(['none', 'wink', 'party', 'bomb', 'pumpkin']);

const BOT_PRESETS = [
  { name: 'NovaViper', primary: '#00f0ff', secondary: '#111936', accent: '#ff2bd6', pattern: 'zigzag', eyeStyle: 'cool', mouthStyle: 'grin', accessory: 'visor', skinId: 'cyber_neon' },
  { name: 'PharaohX', primary: '#ffcb38', secondary: '#1d4ed8', accent: '#fff5b8', pattern: 'armor', eyeStyle: 'angry', mouthStyle: 'grin', accessory: 'crown', skinId: 'golden_pharaoh' },
  { name: 'Sakura99', primary: '#ff9ec7', secondary: '#fff0f6', accent: '#ff4d94', pattern: 'spots', eyeStyle: 'cute', mouthStyle: 'smile', accessory: 'halo', skinId: 'sakura_spirit' },
  { name: 'LavaKing', primary: '#ff4d1a', secondary: '#1f1726', accent: '#ffd000', pattern: 'scales', eyeStyle: 'angry', mouthStyle: 'fangs', accessory: 'horns', skinId: 'lava_titan' },
  { name: 'FrostByte', primary: '#16a3a6', secondary: '#0f7378', accent: '#a3e635', pattern: 'zigzag', eyeStyle: 'cool', mouthStyle: 'smile', accessory: 'goggles', skinId: 'skier' },
  { name: 'JadeFang', primary: '#10e878', secondary: '#052e22', accent: '#d9ff4d', pattern: 'scales', eyeStyle: 'angry', mouthStyle: 'fangs', accessory: 'crown', skinId: 'emerald_viper' },
  { name: 'AuroraZ', primary: '#ff52d9', secondary: '#22d3ee', accent: '#fef08a', pattern: 'rainbow', eyeStyle: 'cool', mouthStyle: 'grin', accessory: 'goggles', skinId: 'prism_aurora' },
  { name: 'VoidLord', primary: '#6d28d9', secondary: '#0f172a', accent: '#38f8ff', pattern: 'spots', eyeStyle: 'wide', mouthStyle: 'smile', accessory: 'halo', skinId: 'galaxy_nova' },
  { name: 'CorgiDash', primary: '#f07c24', secondary: '#fff2df', accent: '#d93829', pattern: 'rings', eyeStyle: 'cute', mouthStyle: 'tongue', accessory: 'ears', skinId: 'corgi' },
];

interface Vec2 {
  x: number;
  y: number;
}

interface PlayerProfile {
  name: string;
  skinId: string;
  skinLevel: number;
  primary: string;
  secondary: string;
  accent: string;
  pattern: string;
  eyeStyle: string;
  mouthStyle: string;
  accessory: string;
  trailStyle: string;
}

interface ServerWorm {
  id: string;
  socket: WebSocket | null;
  profile: PlayerProfile;
  ready: boolean;
  isHost: boolean;
  isBot: boolean;
  behavior: 'aggressive' | 'cautious' | 'forager';
  aiTimer: number;
  aiBoostTimer: number;
  segments: Vec2[];
  angle: number;
  targetAngle: number;
  mass: number;
  radius: number;
  kills: number;
  coins: number;
  boosting: boolean;
  shedAccum: number;
  alive: boolean;
  shield: number;
  emote: string;
  emoteTimer: number;
  deathRank: number;
  aliveSec: number;
  reconnectToken?: string;
  disconnectTimer?: ReturnType<typeof setTimeout> | null;
}

interface ServerFood {
  id: number;
  x: number;
  y: number;
  v: number;
  si: number;
  c: number; // 1 = coin
  cp: number; // 1 = corpse
  age: number;
}

interface Room {
  code: string;
  status: 'waiting' | 'countdown' | 'playing' | 'ended';
  countdownSec: number | null;
  countdownAccum: number;
  timeLeft: number;
  players: Map<string, ServerWorm>;
  foods: ServerFood[];
  nextFoodId: number;
  killSeq: number;
  lastKillFeed: { id: number; text: string; ttl: number } | null;
  createdAt: number;
}

interface ClientMeta {
  id: string;
  roomCode: string | null;
  inputCount: number;
  inputWindowStart: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function sanitizeHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function sanitizeName(val: unknown): string {
  if (typeof val !== 'string') return 'Player';
  const clean = val.replace(/[^\p{L}\p{N}_\- .]/gu, '').trim().slice(0, 18);
  return clean || 'Player';
}

function sanitizeRoomCode(val: unknown): string {
  if (typeof val !== 'string') return '';
  return val.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10);
}

function sanitizeProfile(raw: unknown): PlayerProfile {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const skinId =
    typeof obj.skinId === 'string' && /^[a-z0-9_]{2,28}$/.test(obj.skinId)
      ? obj.skinId
      : 'mony';
  const skinLevel =
    typeof obj.skinLevel === 'number' && Number.isFinite(obj.skinLevel)
      ? clamp(Math.floor(obj.skinLevel), 1, 5)
      : 1;
  return {
    name: sanitizeName(obj.name),
    skinId,
    skinLevel,
    primary: sanitizeHex(obj.primary, '#f4f6fb'),
    secondary: sanitizeHex(obj.secondary, '#dfe5f2'),
    accent: sanitizeHex(obj.accent, '#e61e2a'),
    pattern: VALID_PATTERNS.has(String(obj.pattern)) ? String(obj.pattern) : 'solid',
    eyeStyle: VALID_EYES.has(String(obj.eyeStyle)) ? String(obj.eyeStyle) : 'classic',
    mouthStyle: VALID_MOUTHS.has(String(obj.mouthStyle)) ? String(obj.mouthStyle) : 'oval',
    accessory: VALID_ACCESSORIES.has(String(obj.accessory)) ? String(obj.accessory) : 'none',
    trailStyle: VALID_TRAILS.has(String(obj.trailStyle)) ? String(obj.trailStyle) : 'default',
  };
}

function massToRadius(mass: number): number {
  return clamp(9.2 + Math.pow(Math.max(10, mass), 0.31) * 1.15, 11.2, 40);
}

function massToSegCount(mass: number): number {
  // Compact segment count for smooth low-bandwidth multiplayer streaming
  return Math.floor(clamp(10 + Math.pow(Math.max(10, mass), 0.45) * 1.35, 12, 90));
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'WZ-';
  for (let i = 0; i < 4; i++) {
    out += chars[crypto.randomInt(chars.length)];
  }
  return out;
}

const rooms = new Map<string, Room>();
const clientMeta = new Map<WebSocket, ClientMeta>();

function sendJson(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient send errors on closing sockets
  }
}

function countHumanPlayers(room: Room): number {
  let n = 0;
  for (const w of room.players.values()) {
    if (!w.isBot) n++;
  }
  return n;
}

function getTotalOnlineHumans(): number {
  return clientMeta.size;
}

function createRoom(preferredCode?: string): Room {
  let code = preferredCode || generateRoomCode();
  while (rooms.has(code)) {
    code = generateRoomCode();
  }
  const room: Room = {
    code,
    status: 'waiting',
    countdownSec: null,
    countdownAccum: 0,
    timeLeft: MATCH_DURATION_SEC,
    players: new Map(),
    foods: [],
    nextFoodId: 1,
    killSeq: 1,
    lastKillFeed: null,
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  return room;
}

function serializeLobby(room: Room, selfId: string) {
  return {
    type: 'lobby:state',
    state: {
      roomCode: room.code,
      status: room.status,
      maxPlayers: MAX_ROOM_PLAYERS,
      countdownSec: room.countdownSec,
      selfId,
      onlineTotal: getTotalOnlineHumans(),
      players: Array.from(room.players.values()).map((w) => ({
        id: w.id,
        name: w.profile.name,
        skinId: w.profile.skinId,
        skinLevel: w.profile.skinLevel,
        primary: w.profile.primary,
        secondary: w.profile.secondary,
        accent: w.profile.accent,
        pattern: w.profile.pattern,
        eyeStyle: w.profile.eyeStyle,
        mouthStyle: w.profile.mouthStyle,
        accessory: w.profile.accessory,
        trailStyle: w.profile.trailStyle,
        ready: w.ready,
        isHost: w.isHost,
        isBot: w.isBot,
      })),
    },
  };
}

function broadcastLobby(room: Room): void {
  for (const w of room.players.values()) {
    if (w.socket) {
      sendJson(w.socket, serializeLobby(room, w.id));
    }
  }
}

function spawnFoodItem(room: Room, isCoin: boolean): void {
  const margin = 90;
  room.foods.push({
    id: room.nextFoodId++,
    x: Math.round((Math.random() - 0.5) * (WORLD_SIZE - margin * 2)),
    y: Math.round((Math.random() - 0.5) * (WORLD_SIZE - margin * 2)),
    v: isCoin ? (Math.random() < 0.18 ? 3 : 1) : 4 + Math.floor(Math.random() * 5),
    si: Math.floor(Math.random() * 10),
    c: isCoin ? 1 : 0,
    cp: 0,
    age: 0,
  });
}

function initWormSpawn(worm: ServerWorm, slotIndex: number, totalSlots: number): void {
  const ringR = 520 + Math.random() * 580;
  const ang = (slotIndex / Math.max(1, totalSlots)) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
  const sx = Math.cos(ang) * ringR;
  const sy = Math.sin(ang) * ringR;
  const heading = normalizeAngle(ang + Math.PI + (Math.random() - 0.5) * 0.8);
  const startMass = 15 + (worm.profile.skinLevel - 1) * 5;
  const radius = massToRadius(startMass);
  const segCount = massToSegCount(startMass);
  const spacing = radius * 0.56;

  worm.segments = [];
  for (let i = 0; i < segCount; i++) {
    worm.segments.push({
      x: sx - Math.cos(heading) * i * spacing,
      y: sy - Math.sin(heading) * i * spacing,
    });
  }
  worm.angle = heading;
  worm.targetAngle = heading;
  worm.mass = startMass;
  worm.radius = radius;
  worm.kills = 0;
  worm.coins = 0;
  worm.boosting = false;
  worm.shedAccum = 0;
  worm.alive = true;
  worm.shield = 2.8;
  worm.emote = 'none';
  worm.emoteTimer = 0;
  worm.deathRank = 0;
  worm.aliveSec = 0;
}

function startMatch(room: Room, fillWithBots: boolean): void {
  if (room.status === 'playing') return;

  // Fill remaining slots up to 10 with server-authoritative bots when requested
  if (fillWithBots) {
    let idx = 0;
    while (room.players.size < MAX_ROOM_PLAYERS) {
      const preset = BOT_PRESETS[idx % BOT_PRESETS.length];
      idx++;
      const botId = `bot_${crypto.randomBytes(3).toString('hex')}`;
      const r = Math.random();
      const behavior: ServerWorm['behavior'] =
        r < 0.34 ? 'aggressive' : r < 0.68 ? 'cautious' : 'forager';
      room.players.set(botId, {
        id: botId,
        socket: null,
        profile: {
          ...preset,
          skinLevel: 1 + Math.floor(Math.random() * 4),
          trailStyle: 'default',
        },
        ready: true,
        isHost: false,
        isBot: true,
        behavior,
        aiTimer: 0.2 + Math.random() * 0.5,
        aiBoostTimer: 0,
        segments: [],
        angle: 0,
        targetAngle: 0,
        mass: 15,
        radius: 12,
        kills: 0,
        coins: 0,
        boosting: false,
        shedAccum: 0,
        alive: true,
        shield: 2.5,
        emote: 'none',
        emoteTimer: 0,
        deathRank: 0,
        aliveSec: 0,
      });
    }
  }

  room.status = 'playing';
  room.countdownSec = null;
  room.countdownAccum = 0;
  room.timeLeft = MATCH_DURATION_SEC;
  room.lastKillFeed = null;
  room.foods = [];

  for (let i = 0; i < TARGET_FOOD_COUNT; i++) spawnFoodItem(room, false);
  for (let i = 0; i < TARGET_COIN_COUNT; i++) spawnFoodItem(room, true);

  const list = Array.from(room.players.values());
  list.forEach((w, i) => initWormSpawn(w, i, list.length));

  for (const w of list) {
    if (w.socket) {
      sendJson(w.socket, {
        type: 'match:started',
        roomCode: room.code,
        selfId: w.id,
        reconnectToken: w.reconnectToken || '',
        worldSize: WORLD_SIZE,
        durationSec: MATCH_DURATION_SEC,
        playerCount: list.length,
      });
    }
  }
}

function sendPlayerResult(room: Room, worm: ServerWorm, isTimeUp: boolean): void {
  if (!worm.socket) return;
  const total = room.players.size;
  const sorted = Array.from(room.players.values()).sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return b.mass - a.mass;
  });
  const rank = worm.deathRank > 0 ? worm.deathRank : sorted.findIndex((p) => p.id === worm.id) + 1;
  const rankingBonus = rank === 1 ? 300 : rank <= 3 ? 160 : rank <= 5 ? 80 : 30;
  const killBonus = worm.kills * 45;
  const timeBonus = Math.floor(worm.aliveSec * 0.6);
  const totalBonusCoins = rankingBonus + killBonus + timeBonus;
  const scoreMult = 1 + (worm.profile.skinLevel - 1) * 0.08;
  const mass = Math.floor(worm.mass * scoreMult);
  const xpEarned = Math.max(
    25,
    Math.floor(mass * 0.06 + worm.kills * 42 + worm.aliveSec * 1.1 + (rank === 1 ? 120 : 0))
  );

  sendJson(worm.socket, {
    type: 'match:result',
    summary: {
      mode: 'online',
      rank: clamp(rank, 1, Math.max(1, total)),
      mass,
      coinsCollected: worm.coins,
      defeated: worm.kills,
      lifetimeSec: Math.floor(worm.aliveSec),
      xpEarned,
      rankingBonus,
      timeBonus,
      killBonus,
      totalBonusCoins,
      canRevive: false,
      revivedAlready: true,
      isTimeUp,
    },
  });
}

function dropCorpse(room: Room, worm: ServerWorm): void {
  const dropCount = Math.min(26, Math.max(6, Math.floor(worm.segments.length * 0.55)));
  const valEach = Math.max(5, Math.floor((worm.mass * 0.6) / dropCount));
  const step = Math.max(1, Math.floor(worm.segments.length / dropCount));
  for (let i = 0; i < worm.segments.length; i += step) {
    const seg = worm.segments[i];
    room.foods.push({
      id: room.nextFoodId++,
      x: Math.round(seg.x + (Math.random() - 0.5) * worm.radius * 1.1),
      y: Math.round(seg.y + (Math.random() - 0.5) * worm.radius * 1.1),
      v: valEach,
      si: Math.floor(Math.random() * 10),
      c: Math.random() < 0.2 ? 1 : 0,
      cp: 1,
      age: 0,
    });
  }
}

function updateServerBotAI(room: Room, bot: ServerWorm, allWorms: ServerWorm[]): void {
  const head = bot.segments[0];
  if (!head) return;

  const isCautious = bot.behavior === 'cautious';
  const isAggressive = bot.behavior === 'aggressive';

  bot.aiTimer -= TICK_DT;
  if (bot.aiBoostTimer > 0) {
    bot.aiBoostTimer -= TICK_DT;
    bot.boosting = bot.mass > 24;
  } else {
    bot.boosting = false;
  }

  // Border avoidance
  const margin = isCautious ? 360 : 240;
  if (Math.abs(head.x) > HALF_WORLD - margin || Math.abs(head.y) > HALF_WORLD - margin) {
    bot.targetAngle = Math.atan2(-head.y, -head.x);
    return;
  }

  // Inverse-distance body avoidance
  const lookR = isCautious ? 210 : isAggressive ? 125 : 155;
  const lookR2 = lookR * lookR;
  let rx = 0;
  let ry = 0;
  let threats = 0;
  for (let i = 0; i < allWorms.length; i++) {
    const other = allWorms[i];
    if (!other.alive || other.id === bot.id) continue;
    const segs = other.segments;
    for (let s = 0; s < segs.length; s += 2) {
      const dx = head.x - segs[s].x;
      const dy = head.y - segs[s].y;
      const d2 = dx * dx + dy * dy + 1;
      if (d2 < lookR2) {
        rx += dx / d2;
        ry += dy / d2;
        threats++;
        if (threats >= 6) break;
      }
    }
    if (threats >= 6) break;
  }
  if (threats > 0) {
    bot.targetAngle = Math.atan2(ry, rx);
    if (isCautious && bot.mass > 38) bot.aiBoostTimer = 0.25;
    return;
  }

  if (bot.aiTimer > 0) return;
  bot.aiTimer = isAggressive ? 0.22 : 0.35 + Math.random() * 0.35;

  // Aggressive intercept heuristic
  if (isAggressive && bot.mass > 24) {
    let target: ServerWorm | null = null;
    let bestD2 = 440 * 440;
    for (let i = 0; i < allWorms.length; i++) {
      const cand = allWorms[i];
      if (!cand.alive || cand.id === bot.id || cand.shield > 0) continue;
      const ch = cand.segments[0];
      const d2 = (ch.x - head.x) ** 2 + (ch.y - head.y) ** 2;
      if (d2 > 65 * 65 && d2 < bestD2) {
        bestD2 = d2;
        target = cand;
      }
    }
    if (target) {
      const th = target.segments[0];
      const lead = clamp(Math.sqrt(bestD2) * 0.48, 65, 190);
      const ix = th.x + Math.cos(target.angle) * lead;
      const iy = th.y + Math.sin(target.angle) * lead;
      bot.targetAngle = Math.atan2(iy - head.y, ix - head.x);
      if (bestD2 < 290 * 290 && bot.mass > 38) {
        bot.aiBoostTimer = 0.35;
      }
      return;
    }
  }

  // Seek nearest valuable food
  let bestFood: ServerFood | null = null;
  let bestScore = -1;
  for (let i = 0; i < room.foods.length; i++) {
    const f = room.foods[i];
    const dx = f.x - head.x;
    const dy = f.y - head.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 360 * 360) continue;
    const sc = (f.v * (f.c ? 5 : f.cp ? 3.4 : 1)) / (Math.sqrt(d2) + 24);
    if (sc > bestScore) {
      bestScore = sc;
      bestFood = f;
    }
  }
  if (bestFood) {
    bot.targetAngle = Math.atan2(bestFood.y - head.y, bestFood.x - head.x);
    if (bestFood.cp && !isCautious && bot.mass > 42) bot.aiBoostTimer = 0.4;
  } else {
    bot.targetAngle = normalizeAngle(bot.angle + (Math.random() - 0.5) * 1.1);
  }
}

function tickRoom(room: Room): void {
  // Clean up empty rooms
  if (countHumanPlayers(room) === 0) {
    rooms.delete(room.code);
    return;
  }

  if (room.status === 'waiting') {
    const humans = Array.from(room.players.values()).filter((p) => !p.isBot);
    const allReady = humans.length >= 2 && humans.every((p) => p.ready);
    if (allReady || room.players.size >= MAX_ROOM_PLAYERS) {
      room.status = 'countdown';
      room.countdownSec = 5;
      room.countdownAccum = 0;
      broadcastLobby(room);
    }
    return;
  }

  if (room.status === 'countdown') {
    room.countdownAccum += TICK_DT;
    if (room.countdownAccum >= 1) {
      room.countdownAccum -= 1;
      room.countdownSec = (room.countdownSec ?? 1) - 1;
      if (room.countdownSec <= 0) {
        startMatch(room, true);
      } else {
        broadcastLobby(room);
      }
    }
    return;
  }

  if (room.status !== 'playing') return;

  room.timeLeft = Math.max(0, room.timeLeft - TICK_DT);
  if (room.lastKillFeed) {
    room.lastKillFeed.ttl -= TICK_DT;
    if (room.lastKillFeed.ttl <= 0) room.lastKillFeed = null;
  }

  const allWorms = Array.from(room.players.values());
  let aliveCount = 0;
  for (let i = 0; i < allWorms.length; i++) {
    if (allWorms[i].alive) aliveCount++;
  }

  // Move worms
  for (let i = 0; i < allWorms.length; i++) {
    const w = allWorms[i];
    if (!w.alive) continue;
    w.aliveSec += TICK_DT;
    if (w.shield > 0) w.shield = Math.max(0, w.shield - TICK_DT);
    if (w.emoteTimer > 0) {
      w.emoteTimer -= TICK_DT;
      if (w.emoteTimer <= 0) w.emote = 'none';
    }
    if (w.isBot) {
      updateServerBotAI(room, w, allWorms);
    }

    const turnBonus = 1 + (w.profile.skinLevel - 1) * 0.03;
    const sizeTurn = clamp(1.14 - (w.radius - 11.5) * 0.014, 0.62, 1.14);
    const maxStep = MAX_TURN_SPEED * turnBonus * sizeTurn * TICK_DT;
    const diff = normalizeAngle(w.targetAngle - w.angle);
    const desired = diff * (1 - Math.exp(-13.5 * TICK_DT));
    w.angle = normalizeAngle(w.angle + clamp(desired, -maxStep, maxStep));

    const canBoost = w.boosting && w.mass > 12;
    const speed = BASE_SPEED * (canBoost ? BOOST_MULT : 1);
    if (canBoost) {
      const drain = 9.5 * TICK_DT;
      w.mass = Math.max(10, w.mass - drain);
      w.shedAccum += drain;
      if (w.shedAccum >= 6) {
        w.shedAccum = 0;
        const tail = w.segments[w.segments.length - 1];
        room.foods.push({
          id: room.nextFoodId++,
          x: Math.round(tail.x + (Math.random() - 0.5) * 10),
          y: Math.round(tail.y + (Math.random() - 0.5) * 10),
          v: 4,
          si: Math.floor(Math.random() * 10),
          c: 0,
          cp: 1,
          age: 0,
        });
      }
    }

    w.radius = massToRadius(w.mass);
    const spacing = w.radius * 0.56;
    const head = w.segments[0];
    head.x += Math.cos(w.angle) * speed * TICK_DT;
    head.y += Math.sin(w.angle) * speed * TICK_DT;

    for (let s = 1; s < w.segments.length; s++) {
      const prev = w.segments[s - 1];
      const curr = w.segments[s];
      const dx = prev.x - curr.x;
      const dy = prev.y - curr.y;
      const d = Math.hypot(dx, dy);
      if (d > spacing && d > 0.001) {
        const pull = (d - spacing) / d;
        curr.x += dx * pull;
        curr.y += dy * pull;
      }
    }

    const desiredSegs = massToSegCount(w.mass);
    while (w.segments.length < desiredSegs) {
      const tail = w.segments[w.segments.length - 1];
      w.segments.push({ x: tail.x, y: tail.y });
    }
    if (w.segments.length > desiredSegs + 2) {
      w.segments.pop();
    }

    // Eat nearby food
    const eatR = w.radius + 18;
    const eatR2 = eatR * eatR;
    for (let fIdx = room.foods.length - 1; fIdx >= 0; fIdx--) {
      const f = room.foods[fIdx];
      const dx = head.x - f.x;
      const dy = head.y - f.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= eatR2) {
        if (f.c) {
          w.coins += f.v;
          w.mass += 5;
        } else {
          w.mass += f.v;
        }
        // O(1) swap-remove food
        const last = room.foods.pop()!;
        if (fIdx < room.foods.length) room.foods[fIdx] = last;
      }
    }

    // Border death check
    const limit = HALF_WORLD - w.radius * 0.7;
    if (Math.abs(head.x) >= limit || Math.abs(head.y) >= limit) {
      w.alive = false;
      w.deathRank = aliveCount--;
      dropCorpse(room, w);
      room.lastKillFeed = { id: room.killSeq++, text: `${w.profile.name} hit the wall`, ttl: 2.6 };
      sendPlayerResult(room, w, false);
    }
  }

  // Head-to-body collisions
  for (let i = 0; i < allWorms.length; i++) {
    const a = allWorms[i];
    if (!a.alive || a.shield > 0) continue;
    const ah = a.segments[0];
    let killer: ServerWorm | null = null;

    for (let j = 0; j < allWorms.length; j++) {
      const b = allWorms[j];
      if (!b.alive || a.id === b.id) continue;
      const hitR = a.radius * 0.62 + b.radius * 0.76;
      const hitR2 = hitR * hitR;
      const segs = b.segments;
      for (let s = 0; s < segs.length; s++) {
        const dx = ah.x - segs[s].x;
        const dy = ah.y - segs[s].y;
        if (dx * dx + dy * dy <= hitR2) {
          killer = b;
          break;
        }
      }
      if (killer) break;
    }

    if (killer) {
      a.alive = false;
      a.deathRank = aliveCount--;
      killer.kills += 1;
      killer.coins += 12;
      dropCorpse(room, a);
      room.lastKillFeed = {
        id: room.killSeq++,
        text: `${killer.profile.name} defeated ${a.profile.name}!`,
        ttl: 2.8,
      };
      sendPlayerResult(room, a, false);
    }
  }

  // Age corpses & replenish arena food
  let regularFood = 0;
  let coinCount = 0;
  for (let i = room.foods.length - 1; i >= 0; i--) {
    const f = room.foods[i];
    if (f.cp) {
      f.age += TICK_DT;
      if (f.age > 28) {
        const last = room.foods.pop()!;
        if (i < room.foods.length) room.foods[i] = last;
        continue;
      }
    } else if (f.c) {
      coinCount++;
    } else {
      regularFood++;
    }
  }
  while (regularFood < TARGET_FOOD_COUNT) {
    spawnFoodItem(room, false);
    regularFood++;
  }
  while (coinCount < TARGET_COIN_COUNT) {
    spawnFoodItem(room, true);
    coinCount++;
  }

  // End match when timer finishes or <= 1 worm remains (if match had > 1 worm)
  const humanAlive = allWorms.filter((w) => !w.isBot && w.alive).length;
  const shouldEnd =
    room.timeLeft <= 0 ||
    (allWorms.length > 1 && aliveCount <= 1) ||
    humanAlive === 0;

  if (shouldEnd) {
    for (const w of allWorms) {
      if (w.alive && w.socket) {
        sendPlayerResult(room, w, room.timeLeft <= 0);
      }
    }
    // Reset room back to waiting with remaining connected humans (remove bots)
    for (const [id, w] of Array.from(room.players.entries())) {
      if (w.isBot) {
        room.players.delete(id);
      } else {
        w.ready = false;
        w.alive = false;
      }
    }
    room.status = 'waiting';
    room.countdownSec = null;
    room.timeLeft = MATCH_DURATION_SEC;
    return;
  }

  // Broadcast compact authoritative snapshot to all human clients in the room
  const payload = JSON.stringify({
    type: 'match:snapshot',
    snapshot: {
      t: Date.now(),
      timeLeft: Math.ceil(room.timeLeft),
      worldSize: WORLD_SIZE,
      killFeed: room.lastKillFeed
        ? { id: room.lastKillFeed.id, text: room.lastKillFeed.text }
        : null,
      worms: allWorms
        .filter((w) => w.alive)
        .map((w) => {
          const pts: number[] = new Array(w.segments.length * 2);
          for (let s = 0; s < w.segments.length; s++) {
            pts[s * 2] = Math.round(w.segments[s].x);
            pts[s * 2 + 1] = Math.round(w.segments[s].y);
          }
          return {
            id: w.id,
            name: w.profile.name,
            skinId: w.profile.skinId,
            skinLevel: w.profile.skinLevel,
            primary: w.profile.primary,
            secondary: w.profile.secondary,
            accent: w.profile.accent,
            pattern: w.profile.pattern,
            eyeStyle: w.profile.eyeStyle,
            mouthStyle: w.profile.mouthStyle,
            accessory: w.profile.accessory,
            trailStyle: w.profile.trailStyle,
            angle: Number(w.angle.toFixed(3)),
            mass: Math.round(w.mass),
            radius: Number(w.radius.toFixed(1)),
            kills: w.kills,
            coins: w.coins,
            boosting: w.boosting && w.mass > 12,
            alive: w.alive,
            shield: Number(w.shield.toFixed(2)),
            isBot: w.isBot,
            emote: w.emote,
            pts,
          };
        }),
      foods: room.foods.map((f) => ({
        id: f.id,
        x: f.x,
        y: f.y,
        v: f.v,
        si: f.si,
        c: f.c,
        cp: f.cp,
      })),
    },
  });

  for (let i = 0; i < allWorms.length; i++) {
    const ws = allWorms[i].socket;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(payload);
      } catch {
        // Ignore transient write errors
      }
    }
  }
}

function finalizePlayerRemoval(room: Room, playerId: string): void {
  const leaving = room.players.get(playerId);
  if (!leaving) return;
  if (leaving.disconnectTimer) {
    clearTimeout(leaving.disconnectTimer);
    leaving.disconnectTimer = null;
  }
  if (room.status === 'playing' && leaving.alive) {
    dropCorpse(room, leaving);
  }
  room.players.delete(playerId);

  // Reassign host to next human player
  const remainingHumans = Array.from(room.players.values()).filter((p) => !p.isBot);
  if (remainingHumans.length === 0) {
    rooms.delete(room.code);
    return;
  }
  if (!remainingHumans.some((p) => p.isHost)) {
    remainingHumans[0].isHost = true;
  }
  if (room.status === 'countdown' && remainingHumans.length < 2) {
    room.status = 'waiting';
    room.countdownSec = null;
  }
  if (room.status === 'waiting' || room.status === 'countdown') {
    broadcastLobby(room);
  }
}

function removeClientFromRoom(ws: WebSocket, immediate = true): void {
  const meta = clientMeta.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  const playerId = meta.id;
  meta.roomCode = null;
  if (!room) return;

  const leaving = room.players.get(playerId);
  if (!leaving) return;
  // Ignore stale close events from a socket that was already replaced by a reconnected socket
  if (leaving.socket && leaving.socket !== ws) return;

  if (!immediate && (room.status === 'playing' || room.status === 'waiting' || room.status === 'countdown')) {
    leaving.socket = null;
    leaving.boosting = false;
    if (leaving.disconnectTimer) {
      clearTimeout(leaving.disconnectTimer);
    }
    leaving.disconnectTimer = setTimeout(() => {
      const currentRoom = rooms.get(room.code);
      if (!currentRoom) return;
      const w = currentRoom.players.get(playerId);
      if (w && !w.socket) {
        finalizePlayerRemoval(currentRoom, playerId);
      }
    }, RECONNECT_GRACE_MS);
    return;
  }

  finalizePlayerRemoval(room, playerId);
}

function joinRoom(ws: WebSocket, room: Room, profile: PlayerProfile): void {
  const meta = clientMeta.get(ws);
  if (!meta) return;

  if (meta.roomCode && meta.roomCode !== room.code) {
    removeClientFromRoom(ws);
  }

  // Idempotent guard if already inside this room
  if (room.players.has(meta.id)) {
    const existing = room.players.get(meta.id)!;
    existing.profile = profile;
    broadcastLobby(room);
    return;
  }

  if (room.status === 'playing') {
    sendJson(ws, { type: 'room:error', message: 'Match already in progress. Try another room!' });
    return;
  }
  if (room.players.size >= MAX_ROOM_PLAYERS) {
    sendJson(ws, { type: 'room:error', message: 'Room is full (10/10 players).' });
    return;
  }

  const isHost = countHumanPlayers(room) === 0;
  const reconnectToken = crypto.randomBytes(12).toString('hex');
  room.players.set(meta.id, {
    id: meta.id,
    socket: ws,
    profile,
    ready: false,
    isHost,
    isBot: false,
    behavior: 'forager',
    aiTimer: 0,
    aiBoostTimer: 0,
    segments: [],
    angle: 0,
    targetAngle: 0,
    mass: 15,
    radius: 12,
    kills: 0,
    coins: 0,
    boosting: false,
    shedAccum: 0,
    alive: false,
    shield: 0,
    emote: 'none',
    emoteTimer: 0,
    deathRank: 0,
    aliveSec: 0,
    reconnectToken,
    disconnectTimer: null,
  });

  meta.roomCode = room.code;
  sendJson(ws, {
    type: 'room:session',
    roomCode: room.code,
    selfId: meta.id,
    reconnectToken,
  });
  broadcastLobby(room);
}

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, online: getTotalOnlineHumans() });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values())
      .filter((r) => r.status === 'waiting' || r.status === 'countdown')
      .map((r) => {
        const host = Array.from(r.players.values()).find((p) => p.isHost);
        return {
          roomCode: r.code,
          playerCount: r.players.size,
          maxPlayers: MAX_ROOM_PLAYERS,
          status: r.status,
          hostName: host?.profile.name || 'Host',
        };
      })
      .slice(0, 20);
    res.json({ onlineTotal: getTotalOnlineHumans(), rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 8192,
  });

  wss.on('connection', (ws) => {
    const id = `p_${crypto.randomBytes(4).toString('hex')}`;
    clientMeta.set(ws, {
      id,
      roomCode: null,
      inputCount: 0,
      inputWindowStart: Date.now(),
    });

    sendJson(ws, { type: 'welcome', id, onlineTotal: getTotalOnlineHumans() });

    ws.on('message', (raw) => {
      const meta = clientMeta.get(ws);
      if (!meta) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'room:quick_join': {
          const profile = sanitizeProfile(msg.profile);
          let target: Room | undefined;
          for (const r of rooms.values()) {
            if (
              (r.status === 'waiting' || r.status === 'countdown') &&
              r.players.size < MAX_ROOM_PLAYERS
            ) {
              target = r;
              break;
            }
          }
          if (!target) target = createRoom();
          joinRoom(ws, target, profile);
          break;
        }
        case 'room:create': {
          const profile = sanitizeProfile(msg.profile);
          const room = createRoom();
          joinRoom(ws, room, profile);
          break;
        }
        case 'room:join': {
          const code = sanitizeRoomCode(msg.roomCode);
          const profile = sanitizeProfile(msg.profile);
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'room:error', message: `Room "${code || '?'}" not found.` });
            return;
          }
          joinRoom(ws, room, profile);
          break;
        }
        case 'room:ready': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || (room.status !== 'waiting' && room.status !== 'countdown')) return;
          const player = room.players.get(meta.id);
          if (!player) return;
          player.ready = Boolean(msg.ready);
          if (!player.ready && room.status === 'countdown') {
            room.status = 'waiting';
            room.countdownSec = null;
          }
          broadcastLobby(room);
          break;
        }
        case 'room:start_now': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status === 'playing') return;
          const player = room.players.get(meta.id);
          if (!player || !player.isHost) {
            sendJson(ws, { type: 'room:error', message: 'Only the room host can start early.' });
            return;
          }
          startMatch(room, Boolean(msg.fillBots !== false));
          break;
        }
        case 'room:rejoin': {
          const code = sanitizeRoomCode(msg.roomCode);
          const prevId = typeof msg.playerId === 'string' ? msg.playerId.trim().slice(0, 32) : '';
          const token =
            typeof msg.reconnectToken === 'string' ? msg.reconnectToken.trim().slice(0, 64) : '';
          const room = rooms.get(code);
          const existing = room && prevId ? room.players.get(prevId) : undefined;
          const tokenBuf = Buffer.from(token, 'utf8');
          const expectedBuf = Buffer.from(existing?.reconnectToken || '', 'utf8');
          const tokenValid =
            Boolean(existing && !existing.isBot && existing.reconnectToken && tokenBuf.length === expectedBuf.length) &&
            crypto.timingSafeEqual(tokenBuf, expectedBuf);

          if (!room || !existing || !tokenValid) {
            sendJson(ws, {
              type: 'room:rejoin_failed',
              message: 'Could not rejoin previous match (session expired).',
            });
            return;
          }

          if (existing.disconnectTimer) {
            clearTimeout(existing.disconnectTimer);
            existing.disconnectTimer = null;
          }
          // Replace previous socket cleanly
          existing.socket = ws;
          meta.id = existing.id;
          meta.roomCode = room.code;

          if (room.status === 'playing') {
            sendJson(ws, {
              type: 'match:rejoined',
              roomCode: room.code,
              selfId: existing.id,
              reconnectToken: existing.reconnectToken,
              worldSize: WORLD_SIZE,
              durationSec: Math.max(1, Math.ceil(room.timeLeft)),
              playerCount: room.players.size,
              alive: existing.alive,
            });
            if (!existing.alive) {
              sendPlayerResult(room, existing, false);
            }
          } else if (room.status === 'waiting' || room.status === 'countdown') {
            sendJson(ws, {
              type: 'room:session',
              roomCode: room.code,
              selfId: existing.id,
              reconnectToken: existing.reconnectToken,
            });
            broadcastLobby(room);
          } else {
            sendJson(ws, {
              type: 'room:rejoin_failed',
              message: 'Match ended while reconnecting.',
            });
          }
          break;
        }
        case 'room:leave': {
          removeClientFromRoom(ws, true);
          break;
        }
        case 'game:input': {
          const now = Date.now();
          if (now - meta.inputWindowStart >= 1000) {
            meta.inputWindowStart = now;
            meta.inputCount = 0;
          }
          if (++meta.inputCount > MAX_INPUT_PER_SEC) return;
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const worm = room.players.get(meta.id);
          if (!worm || !worm.alive) return;
          if (typeof msg.angle === 'number' && Number.isFinite(msg.angle)) {
            worm.targetAngle = normalizeAngle(msg.angle);
          }
          if (typeof msg.boosting === 'boolean') {
            worm.boosting = msg.boosting;
          }
          break;
        }
        case 'game:emote': {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== 'playing') return;
          const worm = room.players.get(meta.id);
          if (!worm || !worm.alive) return;
          const emote = String(msg.emote || 'wink');
          if (VALID_EMOTES.has(emote)) {
            worm.emote = emote;
            worm.emoteTimer = 2.4;
          }
          break;
        }
        case 'ping': {
          const clientTs = typeof msg.t === 'number' && Number.isFinite(msg.t) ? msg.t : Date.now();
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', t: clientTs }));
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(ws, false);
      clientMeta.delete(ws);
    });

    ws.on('error', () => {
      removeClientFromRoom(ws, false);
      clientMeta.delete(ws);
    });
  });

  // Authoritative 20Hz simulation loop across all active rooms
  setInterval(() => {
    for (const room of Array.from(rooms.values())) {
      tickRoom(room);
    }
  }, Math.round(1000 / TICK_HZ));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Worms Zone Arena server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
