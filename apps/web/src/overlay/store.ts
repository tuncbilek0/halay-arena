import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import {
  DEFAULT_SETTINGS,
  toPublicSettings,
  type FxEvent,
  type CuvalSnapshot,
  type GameStateSnapshot,
  type HalatSnapshot,
  type MusicTrack,
  type OverlayPerf,
  type PublicSettings,
} from '@halay/shared';

export interface HudItem {
  id: number;
  fx: FxEvent;
  at: number;
}

interface OverlayStore {
  connected: boolean;
  /** Sunucudan gercek durum en az bir kez geldi mi (oncesi yer tutucu bos durumdur) */
  hasState: boolean;
  settings: PublicSettings;
  state: GameStateSnapshot;
  music: MusicTrack[];
  feed: HudItem[];
  banner: HudItem | null;
  announce: Extract<FxEvent, { kind: 'announce' }> | null;
  /** Ankara havasi: ortada kasikla oynayanlarin kimlikleri (0: meydanin yildizi) */
  center: string[];
  /** Halat cekme durumu (sunucudan gelmeden null) */
  halat: HalatSnapshot | null;
  halatFeed: HudItem[];
  halatBanner: HudItem | null;
  /** Cuval yarisi durumu (sunucudan gelmeden null) */
  cuval: CuvalSnapshot | null;
  cuvalFeed: HudItem[];
  cuvalBanner: HudItem | null;
  pushFx: (fx: FxEvent) => void;
  dismiss: (id: number) => void;
}

const emptyState: GameStateSnapshot = {
  status: 'running',
  serverTime: Date.now(),
  chain: [],
  leaderId: null,
  queue: [],
  capacity: 40,
  effects: [],
  musicians: { drummer: { label: 'Davulcu' }, zurna: { label: 'Zurnacı' } },
  likeMeter: { value: 0, target: 300 },
  taki: { ceyrek: 0, yarim: 0, tam: 0, bilezik: 0 },
  version: 0,
};

let seq = 0;

export const useOverlay = create<OverlayStore>((set, get) => ({
  connected: false,
  hasState: false,
  settings: toPublicSettings(DEFAULT_SETTINGS),
  state: emptyState,
  music: [],
  feed: [],
  banner: null,
  announce: null,
  center: [],
  halat: null,
  halatFeed: [],
  halatBanner: null,
  cuval: null,
  cuvalFeed: [],
  cuvalBanner: null,
  pushFx: (fx) => {
    const item: HudItem = { id: ++seq, fx, at: Date.now() };
    if (fx.kind === 'announce') {
      set({ announce: fx });
      return;
    }
    if (fx.kind === 'cuval') {
      if (fx.event === 'start' || fx.event === 'race_end' || fx.event === 'turbo') set({ cuvalBanner: item });
      if (fx.event === 'join' || fx.event === 'queued' || fx.event === 'gift' || fx.event === 'turbo') {
        const feed = get().cuvalFeed;
        const last = feed[feed.length - 1]?.fx;
        if (
          fx.event === 'gift' &&
          last?.kind === 'cuval' &&
          last.event === 'gift' &&
          last.userId === fx.userId &&
          last.giftName === fx.giftName &&
          Date.now() - feed[feed.length - 1].at < 6000
        ) {
          set({ cuvalFeed: [...feed.slice(0, -1), { ...item, fx: { ...fx, count: (last.count ?? 1) + (fx.count ?? 1) } }] });
        } else set({ cuvalFeed: [...feed, item].slice(-4) });
      }
      return;
    }
    if (fx.kind === 'halat') {
      if (fx.event === 'round_end' || fx.event === 'round_start' || fx.event === 'surge') set({ halatBanner: item });
      if (fx.event === 'join' || fx.event === 'gift' || fx.event === 'surge') {
        const feed = get().halatFeed;
        const last = feed[feed.length - 1]?.fx;
        // Seri hediyenin parcalari tek satirda birlesir ("x3")
        if (
          fx.event === 'gift' &&
          last?.kind === 'halat' &&
          last.event === 'gift' &&
          last.userId === fx.userId &&
          last.giftName === fx.giftName &&
          Date.now() - feed[feed.length - 1].at < 6000
        ) {
          set({ halatFeed: [...feed.slice(0, -1), { ...item, fx: { ...fx, count: (last.count ?? 1) + (fx.count ?? 1) } }] });
        } else set({ halatFeed: [...feed, item].slice(-4) });
      }
      return;
    }
    const bannerKinds =
      fx.kind === 'leader' ||
      (fx.kind === 'gift' && (fx.tier === 'huge' || fx.tier === 'large')) ||
      (fx.kind === 'effect' && (fx.effect.action === 'stage_show' || fx.effect.action === 'couple_dance')) ||
      fx.kind === 'likeMeter' ||
      fx.kind === 'tavaf' ||
      fx.kind === 'ramy';
    // Takı icin buyuk bant yok: sik gelir ve gelin-damat yakin planini kapatir; ust cubuktaki sayac "+N" ile gosterir
    if (bannerKinds) set({ banner: item });
    const feedKinds = fx.kind === 'join' || fx.kind === 'gift' || fx.kind === 'follow' || fx.kind === 'share' || fx.kind === 'queued';
    if (feedKinds) {
      const feed = [...get().feed, item].slice(-5);
      set({ feed });
    }
  },
  dismiss: (id) =>
    set({
      feed: get().feed.filter((f) => f.id !== id),
      halatFeed: get().halatFeed.filter((f) => f.id !== id),
      cuvalFeed: get().cuvalFeed.filter((f) => f.id !== id),
    }),
}));

type MusicCmd = { action: 'next' | 'play'; file?: string };
const musicListeners = new Set<(c: MusicCmd) => void>();
/** Panelden gelen muzik komutlari (siradaki sarki, sarki cal) */
export function onMusicCmd(fn: (c: MusicCmd) => void): () => void {
  musicListeners.add(fn);
  return () => musicListeners.delete(fn);
}

/** Calan sarkiyi sunucuya bildirir (panelde "su an caliyor") */
export function reportNowPlaying(file: string | null): void {
  socket?.emit('nowPlaying', { file });
}

type FxListener = (fx: FxEvent) => void;
const fxListeners = new Set<FxListener>();
export function onFx(fn: FxListener): () => void {
  fxListeners.add(fn);
  return () => fxListeners.delete(fn);
}

let socket: Socket | null = null;

export function connectOverlay(): Socket {
  if (socket) return socket;
  socket = io('/overlay', { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  socket.on('connect', () => useOverlay.setState({ connected: true }));
  // Sunucu yeni bir surumle yeniden basladiysa sayfa kendini yeniler (ilk gelen kimlik bu sayfanin surumudur)
  let build: string | null = null;
  socket.on('build', (id: string) => {
    if (build === null) build = id;
    else if (id && id !== build) setTimeout(() => window.location.reload(), 1500 + Math.random() * 1500);
  });
  socket.on('disconnect', () => useOverlay.setState({ connected: false }));
  socket.on('settings', (s: PublicSettings) => useOverlay.setState({ settings: s }));
  socket.on('music', (m: MusicTrack[]) => useOverlay.setState({ music: m }));
  socket.on('state', (s: GameStateSnapshot) => useOverlay.setState({ state: s, hasState: true }));
  socket.on('halat', (h: HalatSnapshot) => useOverlay.setState({ halat: h }));
  socket.on('cuval', (c: CuvalSnapshot) => useOverlay.setState({ cuval: c }));
  socket.on('music:cmd', (c: MusicCmd) => {
    for (const fn of musicListeners) fn(c);
  });
  socket.on('fx', (fx: FxEvent) => {
    useOverlay.getState().pushFx(fx);
    for (const fn of fxListeners) {
      try {
        fn(fx);
      } catch (e) {
        console.error(e);
      }
    }
  });
  return socket;
}

export function reportPerf(p: Omit<OverlayPerf, 'at'>): void {
  socket?.emit('perf', p);
}
