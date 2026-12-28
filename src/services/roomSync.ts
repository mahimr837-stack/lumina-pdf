import Peer, { type DataConnection } from 'peerjs';
import { createId } from '../utils/id';

export type RoomRole = 'host' | 'guest';
export type RoomConnectionStatus = 'connecting' | 'p2p-live' | 'local-only';

export interface RoomMessage {
  id: string;
  sender: string;
  senderId: string;
  text: string;
  page?: number;
  createdAt: number;
}

export interface RoomPeer {
  id: string;
  name: string;
  color: string;
  page: number;
  cursor?: { x: number; y: number };
  lastSeen: number;
}

export type RoomEvent =
  | { type: 'join'; peer: RoomPeer }
  | { type: 'leave'; peerId: string }
  | { type: 'heartbeat'; peer: RoomPeer }
  | { type: 'page'; peerId: string; page: number }
  | { type: 'cursor'; peerId: string; page: number; x: number; y: number }
  | { type: 'chat'; message: RoomMessage }
  | { type: 'highlight'; sender: string; page: number; text: string; color: string };

const PEER_COLORS = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];
const MAX_CACHED_MESSAGES = 200;
const roomMessageCache = new Map<string, RoomMessage[]>();
const FALLBACK_TAB_ID = createId('tab');

function getTabId(): string {
  try {
    const key = 'lumina:tab-id';
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const next = createId('tab');
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return FALLBACK_TAB_ID;
  }
}

export function getCachedRoomMessages(code: string): RoomMessage[] {
  const key = code.trim().toUpperCase();
  return roomMessageCache.get(key) ? [...roomMessageCache.get(key)!] : [];
}

export function appendCachedRoomMessage(code: string, msg: RoomMessage): RoomMessage[] {
  const key = code.trim().toUpperCase();
  const prev = roomMessageCache.get(key) || [];
  if (prev.some((m) => m.id === msg.id)) {
    return [...prev];
  }
  const next = [...prev, msg];
  const bounded = next.length > MAX_CACHED_MESSAGES ? next.slice(next.length - MAX_CACHED_MESSAGES) : next;
  roomMessageCache.set(key, bounded);
  return [...bounded];
}

export function clearCachedRoomMessages(code: string): void {
  roomMessageCache.delete(code.trim().toUpperCase());
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function getLocalPeerIdentity(): { id: string; name: string; color: string } {
  const key = 'lumina:peer-identity';
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  const id = createId('peer');
  const num = Math.floor(100 + Math.random() * 900);
  const identity = {
    id,
    name: `Learner-${num}`,
    color: PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)],
  };
  try {
    localStorage.setItem(key, JSON.stringify(identity));
  } catch {
    // ignore
  }
  return identity;
}

export class RoomChannel {
  private bc: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  private listeners = new Set<(ev: RoomEvent) => void>();
  private statusListeners = new Set<(status: RoomConnectionStatus) => void>();
  private status: RoomConnectionStatus = 'connecting';
  public readonly code: string;
  public readonly role: RoomRole;
  public readonly me: RoomPeer;

  constructor(code: string, page = 1, role: RoomRole = 'host', wsUrl?: string) {
    this.code = code.toUpperCase();
    this.role = role;
    const base = getLocalPeerIdentity();
    const tabId = getTabId();
    this.me = {
      id: `${base.id}-${tabId}`,
      name: base.name,
      color: base.color,
      page,
      lastSeen: Date.now(),
    };

    // 1. Instant same-device multi-tab sync via BroadcastChannel
    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`lumina-room-${this.code}`);
      this.bc.onmessage = (e) => {
        if (e.data && typeof e.data === 'object') {
          this.emit(e.data as RoomEvent);
        }
      };
    }

    // 2. Cross-device serverless WebRTC P2P sync via PeerJS
    this.initPeerJs();

    // 3. Optional custom WebSocket relay
    if (wsUrl && wsUrl.trim()) {
      try {
        this.ws = new WebSocket(`${wsUrl.replace(/\/$/, '')}?room=${this.code}`);
        this.ws.onmessage = (e) => {
          try {
            const parsed = JSON.parse(String(e.data));
            this.emit(parsed as RoomEvent);
          } catch {
            // ignore non-json
          }
        };
      } catch {
        // Optional remote WS failed silently
      }
    }

    this.broadcast({ type: 'join', peer: this.me });
  }

  private setStatus(next: RoomConnectionStatus) {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }

  public getStatus(): RoomConnectionStatus {
    return this.status;
  }

  public onStatus(cb: (status: RoomConnectionStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.status);
    return () => this.statusListeners.delete(cb);
  }

  private attachConnection(conn: DataConnection) {
    conn.on('open', () => {
      this.connections.set(conn.peer, conn);
      this.setStatus('p2p-live');
      try {
        conn.send({ type: 'join', peer: this.me } satisfies RoomEvent);
      } catch {
        // ignore send errors on closing channel
      }
    });

    conn.on('data', (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const ev = raw as RoomEvent;
      this.emit(ev);
      // Host relays messages to other connected guests
      if (this.role === 'host') {
        for (const [peerId, other] of this.connections) {
          if (peerId !== conn.peer && other.open) {
            try {
              other.send(ev);
            } catch {
              // ignore
            }
          }
        }
      }
    });

    conn.on('close', () => {
      this.connections.delete(conn.peer);
    });

    conn.on('error', () => {
      this.connections.delete(conn.peer);
    });
  }

  private initPeerJs() {
    try {
      const hostPeerId = `lumina-room-${this.code}`;
      const peer =
        this.role === 'host'
          ? new Peer(hostPeerId, { debug: 0 })
          : new Peer({ debug: 0 });
      this.peer = peer;

      peer.on('open', () => {
        if (this.role === 'host') {
          this.setStatus('p2p-live');
        } else {
          try {
            const conn = peer.connect(hostPeerId, { reliable: true });
            this.attachConnection(conn);
          } catch {
            this.setStatus('local-only');
          }
        }
      });

      peer.on('connection', (conn) => {
        this.attachConnection(conn);
      });

      peer.on('error', () => {
        // Gracefully fall back to local BroadcastChannel without uncaught errors
        this.setStatus('local-only');
      });

      peer.on('disconnected', () => {
        if (this.connections.size === 0) {
          this.setStatus('local-only');
        }
      });
    } catch {
      this.setStatus('local-only');
    }
  }

  private emit(ev: RoomEvent) {
    if (ev.type === 'chat') {
      appendCachedRoomMessage(this.code, ev.message);
    }
    for (const cb of this.listeners) cb(ev);
  }

  public onEvent(cb: (ev: RoomEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public broadcast(ev: RoomEvent) {
    if (ev.type === 'chat') {
      appendCachedRoomMessage(this.code, ev.message);
    }
    this.bc?.postMessage(ev);
    for (const conn of this.connections.values()) {
      if (conn.open) {
        try {
          conn.send(ev);
        } catch {
          // ignore
        }
      }
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(ev));
    }
  }

  public close() {
    this.broadcast({ type: 'leave', peerId: this.me.id });
    for (const conn of this.connections.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.connections.clear();
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
    this.bc?.close();
    this.ws?.close();
    this.listeners.clear();
    this.statusListeners.clear();
  }
}

/** Deterministic decorative QR-style invite matrix SVG for offline sharing */
export function buildRoomInviteSvg(code: string): string {
  const size = 21;
  const cell = 6;
  const pad = 12;
  const total = size * cell + pad * 2;
  const rects: string[] = [];

  const drawFinder = (ox: number, oy: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const edge = x === 0 || x === 6 || y === 0 || y === 6;
        const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        if (edge || inner) {
          rects.push(
            `<rect x="${pad + (ox + x) * cell}" y="${pad + (oy + y) * cell}" width="${cell}" height="${cell}" fill="#1b1a17"/>`
          );
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  let seed = 0;
  for (let i = 0; i < code.length; i++) {
    seed = (seed * 31 + code.charCodeAt(i)) >>> 0;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inTL = x < 8 && y < 8;
      const inTR = x >= size - 8 && y < 8;
      const inBL = x < 8 && y >= size - 8;
      if (inTL || inTR || inBL) continue;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      if ((seed >>> 29) & 1) {
        rects.push(
          `<rect x="${pad + x * cell}" y="${pad + y * cell}" width="${cell}" height="${cell}" fill="#1b1a17"/>`
        );
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}"><rect width="${total}" height="${total}" rx="8" fill="#ffffff"/>${rects.join('')}</svg>`;
}
