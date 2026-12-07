import { getSkinById } from './data';
import type {
  EmoteId,
  OnlineLobbyState,
  OnlineSnapshotPayload,
  PlayerSave,
  RunSummary,
} from './types';

export type OnlineConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface OnlineReconnectState {
  reconnecting: boolean;
  attempt: number;
  maxAttempts: number;
}

export interface OnlineClientCallbacks {
  onStatusChange?: (status: OnlineConnectionStatus) => void;
  onReconnectChange?: (info: OnlineReconnectState) => void;
  onLobbyState?: (state: OnlineLobbyState) => void;
  onMatchStarted?: (info: {
    roomCode: string;
    selfId: string;
    worldSize: number;
    durationSec: number;
    playerCount: number;
  }) => void;
  onMatchRejoined?: (info: {
    roomCode: string;
    selfId: string;
    worldSize: number;
    durationSec: number;
    playerCount: number;
    alive: boolean;
  }) => void;
  onRejoinFailed?: (message: string) => void;
  onSnapshot?: (snapshot: OnlineSnapshotPayload) => void;
  onResult?: (summary: RunSummary) => void;
  onError?: (message: string) => void;
  onOnlineCount?: (count: number) => void;
  onPing?: (pingMs: number) => void;
}

const MAX_RECONNECT_ATTEMPTS = 12;
const STALE_SOCKET_TIMEOUT_MS = 8500;

export function buildOnlineProfile(save: PlayerSave) {
  const base = getSkinById(save.selectedSkinId);
  const isMony = base.id === 'mony';
  const custom = save.customAppearance;
  const accessory =
    custom.accessory && custom.accessory !== 'none'
      ? custom.accessory
      : base.headAccessory || 'none';
  return {
    name: save.nickname || 'Player',
    skinId: base.id,
    skinLevel: Math.max(1, Math.min(5, save.skinLevels[base.id] || 1)),
    primary: isMony ? custom.color : base.primary,
    secondary: isMony ? custom.secondary : base.secondary,
    accent: base.accent,
    pattern: isMony ? custom.pattern : base.pattern,
    eyeStyle: isMony ? custom.eyeStyle : base.eyeStyle,
    mouthStyle: isMony ? custom.mouthStyle : base.mouthStyle,
    accessory,
    trailStyle: custom.trailStyle || 'default',
  };
}

export class OnlineClient {
  private ws: WebSocket | null = null;
  private callbacks: OnlineClientCallbacks = {};
  private closedByUser = false;
  private hasConnectedOnce = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastServerActivityMs = 0;
  private pendingQueue: string[] = [];
  private selfId = '';

  // Active session info for transparent auto-rejoin after a dropped connection
  private activeRoomCode = '';
  private sessionPlayerId = '';
  private reconnectToken = '';
  private awaitingRejoin = false;
  private lastInput: { angle: number; boosting: boolean } | null = null;
  private onlineListenerBound = false;

  private handleBrowserOnline = () => {
    if (this.closedByUser) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connect(true);
  };

  setCallbacks(callbacks: OnlineClientCallbacks): void {
    this.callbacks = callbacks;
  }

  getSelfId(): string {
    return this.selfId;
  }

  private bindNetworkEvents(): void {
    if (this.onlineListenerBound || typeof window === 'undefined') return;
    window.addEventListener('online', this.handleBrowserOnline);
    this.onlineListenerBound = true;
  }

  private unbindNetworkEvents(): void {
    if (!this.onlineListenerBound || typeof window === 'undefined') return;
    window.removeEventListener('online', this.handleBrowserOnline);
    this.onlineListenerBound = false;
  }

  private clearSession(): void {
    this.activeRoomCode = '';
    this.sessionPlayerId = '';
    this.reconnectToken = '';
    this.awaitingRejoin = false;
    this.lastInput = null;
  }

  private scheduleReconnect(): void {
    if (this.closedByUser) return;
    if (this.reconnectTimer !== null) return;

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.callbacks.onReconnectChange?.({
        reconnecting: false,
        attempt: this.reconnectAttempts,
        maxAttempts: MAX_RECONNECT_ATTEMPTS,
      });
      this.callbacks.onStatusChange?.('disconnected');
      if (this.activeRoomCode) {
        this.clearSession();
        this.callbacks.onRejoinFailed?.('Connection lost. Unable to rejoin match.');
      }
      return;
    }

    this.reconnectAttempts += 1;
    const baseDelay = Math.min(4500, 480 * Math.pow(1.42, this.reconnectAttempts - 1));
    const jitter = Math.round(Math.random() * 240);
    const delay = Math.round(baseDelay + jitter);

    this.callbacks.onStatusChange?.('reconnecting');
    this.callbacks.onReconnectChange?.({
      reconnecting: true,
      attempt: this.reconnectAttempts,
      maxAttempts: MAX_RECONNECT_ATTEMPTS,
    });

    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect(true);
    }, delay);
  }

  connect(isRetry = false): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    this.closedByUser = false;
    this.bindNetworkEvents();

    const isReconnecting = isRetry || (this.hasConnectedOnce && Boolean(this.activeRoomCode));
    this.callbacks.onStatusChange?.(isReconnecting ? 'reconnecting' : 'connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.hasConnectedOnce = true;
        this.lastServerActivityMs = performance.now();

        const shouldRejoin = Boolean(
          this.activeRoomCode && this.sessionPlayerId && this.reconnectToken
        );

        if (shouldRejoin) {
          this.awaitingRejoin = true;
          try {
            ws.send(
              JSON.stringify({
                type: 'room:rejoin',
                roomCode: this.activeRoomCode,
                playerId: this.sessionPlayerId,
                reconnectToken: this.reconnectToken,
              })
            );
          } catch {
            // Will retry via onclose
          }
        } else {
          this.reconnectAttempts = 0;
          this.callbacks.onReconnectChange?.({
            reconnecting: false,
            attempt: 0,
            maxAttempts: MAX_RECONNECT_ATTEMPTS,
          });
          this.callbacks.onStatusChange?.('connected');
          // Flush any queued messages cleanly
          while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
            const msg = this.pendingQueue.shift()!;
            ws.send(msg);
          }
        }
        this.startPingLoop();
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        this.lastServerActivityMs = performance.now();

        let data: Record<string, unknown>;
        try {
          data = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        if (!data || typeof data.type !== 'string') return;

        switch (data.type) {
          case 'welcome':
            if (!this.awaitingRejoin && typeof data.id === 'string') {
              this.selfId = data.id;
            }
            if (typeof data.onlineTotal === 'number') {
              this.callbacks.onOnlineCount?.(data.onlineTotal);
            }
            break;
          case 'room:session':
            if (typeof data.roomCode === 'string') this.activeRoomCode = data.roomCode;
            if (typeof data.selfId === 'string') {
              this.selfId = data.selfId;
              this.sessionPlayerId = data.selfId;
            }
            if (typeof data.reconnectToken === 'string') {
              this.reconnectToken = data.reconnectToken;
            }
            if (this.awaitingRejoin) {
              this.awaitingRejoin = false;
              this.reconnectAttempts = 0;
              this.callbacks.onReconnectChange?.({
                reconnecting: false,
                attempt: 0,
                maxAttempts: MAX_RECONNECT_ATTEMPTS,
              });
              this.callbacks.onStatusChange?.('connected');
            }
            break;
          case 'lobby:state':
            if (data.state) {
              const st = data.state as OnlineLobbyState;
              this.selfId = st.selfId || this.selfId;
              this.activeRoomCode = st.roomCode || this.activeRoomCode;
              this.sessionPlayerId = st.selfId || this.sessionPlayerId;
              this.callbacks.onLobbyState?.(st);
            }
            break;
          case 'match:started':
            this.selfId = String(data.selfId || this.selfId);
            this.sessionPlayerId = this.selfId;
            this.activeRoomCode = String(data.roomCode || this.activeRoomCode);
            if (typeof data.reconnectToken === 'string' && data.reconnectToken) {
              this.reconnectToken = data.reconnectToken;
            }
            this.awaitingRejoin = false;
            this.callbacks.onMatchStarted?.({
              roomCode: this.activeRoomCode,
              selfId: this.selfId,
              worldSize: Number(data.worldSize || 3000),
              durationSec: Number(data.durationSec || 240),
              playerCount: Number(data.playerCount || 10),
            });
            break;
          case 'match:rejoined': {
            this.awaitingRejoin = false;
            this.reconnectAttempts = 0;
            this.selfId = String(data.selfId || this.sessionPlayerId || this.selfId);
            this.sessionPlayerId = this.selfId;
            this.activeRoomCode = String(data.roomCode || this.activeRoomCode);
            if (typeof data.reconnectToken === 'string' && data.reconnectToken) {
              this.reconnectToken = data.reconnectToken;
            }
            this.callbacks.onReconnectChange?.({
              reconnecting: false,
              attempt: 0,
              maxAttempts: MAX_RECONNECT_ATTEMPTS,
            });
            this.callbacks.onStatusChange?.('connected');
            // Replay latest steering input immediately so control resumes smoothly
            if (this.lastInput) {
              this.sendInput(this.lastInput.angle, this.lastInput.boosting);
            }
            this.callbacks.onMatchRejoined?.({
              roomCode: this.activeRoomCode,
              selfId: this.selfId,
              worldSize: Number(data.worldSize || 3000),
              durationSec: Number(data.durationSec || 240),
              playerCount: Number(data.playerCount || 10),
              alive: data.alive !== false,
            });
            break;
          }
          case 'room:rejoin_failed':
            this.clearSession();
            this.reconnectAttempts = 0;
            this.callbacks.onReconnectChange?.({
              reconnecting: false,
              attempt: 0,
              maxAttempts: MAX_RECONNECT_ATTEMPTS,
            });
            this.callbacks.onStatusChange?.('connected');
            this.callbacks.onRejoinFailed?.(
              String(data.message || 'Match ended while disconnected.')
            );
            break;
          case 'match:snapshot':
            if (data.snapshot) {
              this.callbacks.onSnapshot?.(data.snapshot as OnlineSnapshotPayload);
            }
            break;
          case 'match:result':
            this.clearSession();
            if (data.summary) {
              this.callbacks.onResult?.(data.summary as RunSummary);
            }
            break;
          case 'room:error':
            this.callbacks.onError?.(String(data.message || 'Room error'));
            break;
          case 'pong':
            if (typeof data.t === 'number' && Number.isFinite(data.t)) {
              const rtt = Math.max(1, Math.min(9999, Math.round(performance.now() - data.t)));
              this.callbacks.onPing?.(rtt);
            }
            break;
        }
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.stopPingLoop();
        this.ws = null;
        this.awaitingRejoin = false;
        if (!this.closedByUser) {
          this.scheduleReconnect();
        } else {
          this.callbacks.onReconnectChange?.({
            reconnecting: false,
            attempt: 0,
            maxAttempts: MAX_RECONNECT_ATTEMPTS,
          });
          this.callbacks.onStatusChange?.('disconnected');
        }
      };

      ws.onerror = () => {
        // Error handler delegates cleanly to onclose reconnect flow
      };
    } catch {
      if (!this.closedByUser) {
        this.scheduleReconnect();
      } else {
        this.callbacks.onStatusChange?.('disconnected');
        this.callbacks.onError?.('Could not open multiplayer connection.');
      }
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    this.unbindNetworkEvents();
    this.stopPingLoop();
    this.pendingQueue = [];
    this.clearSession();
    this.reconnectAttempts = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'room:leave' }));
        }
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.callbacks.onReconnectChange?.({
      reconnecting: false,
      attempt: 0,
      maxAttempts: MAX_RECONNECT_ATTEMPTS,
    });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const fire = () => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      // Silent half-open socket watchdog: if server hasn't sent anything in > 8.5s, bounce WS
      if (
        this.lastServerActivityMs > 0 &&
        performance.now() - this.lastServerActivityMs > STALE_SOCKET_TIMEOUT_MS
      ) {
        try {
          this.ws.close();
        } catch {
          // Ignore
        }
        return;
      }
      try {
        this.ws.send(JSON.stringify({ type: 'ping', t: performance.now() }));
      } catch {
        // Ignore transient send failures
      }
    };
    fire();
    this.pingTimer = window.setInterval(fire, 2500);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(payload: unknown): void {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && !this.awaitingRejoin) {
      this.ws.send(raw);
    } else if (!this.closedByUser) {
      if (this.pendingQueue.length < 12) this.pendingQueue.push(raw);
      this.connect();
    }
  }

  quickJoin(save: PlayerSave): void {
    this.clearSession();
    this.send({ type: 'room:quick_join', profile: buildOnlineProfile(save) });
  }

  createRoom(save: PlayerSave): void {
    this.clearSession();
    this.send({ type: 'room:create', profile: buildOnlineProfile(save) });
  }

  joinRoom(roomCode: string, save: PlayerSave): void {
    this.clearSession();
    this.send({ type: 'room:join', roomCode, profile: buildOnlineProfile(save) });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'room:ready', ready });
  }

  startNow(fillBots = true): void {
    this.send({ type: 'room:start_now', fillBots });
  }

  leaveRoom(): void {
    this.clearSession();
    this.send({ type: 'room:leave' });
  }

  sendInput(angle: number, boosting: boolean): void {
    this.lastInput = { angle, boosting };
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.awaitingRejoin) return;
    try {
      this.ws.send(
        JSON.stringify({
          type: 'game:input',
          angle: Number(angle.toFixed(3)),
          boosting,
        })
      );
    } catch {
      // Ignore transient send failure; reconnect loop handles it
    }
  }

  sendEmote(emote: EmoteId): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.awaitingRejoin) return;
    try {
      this.ws.send(JSON.stringify({ type: 'game:emote', emote }));
    } catch {
      // Ignore
    }
  }
}
