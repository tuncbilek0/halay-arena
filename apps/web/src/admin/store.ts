import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import type {
  AdminStatus,
  BlockedUser,
  CommandDef,
  FeedEntry,
  FxEvent,
  GameStateSnapshot,
  GiftCatalogItem,
  GiftRule,
  HalatSnapshot,
  CuvalSnapshot,
  MusicTrack,
  SessionStats,
  Settings,
} from '@halay/shared';

const TOKEN_KEY = 'halayarena.adminToken';

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(t: string | null) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* depolama kapali olabilir */
  }
}

export interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'err' | 'info';
}

interface AdminStore {
  token: string | null;
  ready: boolean;
  socketOk: boolean;
  settings: Settings | null;
  commands: CommandDef[];
  giftRules: GiftRule[];
  blocked: BlockedUser[];
  catalog: GiftCatalogItem[];
  status: AdminStatus | null;
  state: GameStateSnapshot | null;
  halat: HalatSnapshot | null;
  cuval: CuvalSnapshot | null;
  stats: SessionStats | null;
  music: MusicTrack[];
  feed: FeedEntry[];
  recentGifts: Extract<FxEvent, { kind: 'gift' }>[];
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  logout: () => void;
}

let toastSeq = 0;

export const useAdmin = create<AdminStore>((set, get) => ({
  token: readToken(),
  ready: false,
  socketOk: false,
  settings: null,
  commands: [],
  giftRules: [],
  blocked: [],
  catalog: [],
  status: null,
  state: null,
  halat: null,
  cuval: null,
  stats: null,
  music: [],
  feed: [],
  recentGifts: [],
  toasts: [],
  toast: (text, tone = 'info') => {
    const id = ++toastSeq;
    set({ toasts: [...get().toasts, { id, text, tone }].slice(-4) });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 3500);
  },
  logout: () => {
    writeToken(null);
    socket?.close();
    socket = null;
    set({ token: null, ready: false });
  },
}));

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const token = useAdmin.getState().token;
  const res = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    /* bos govde */
  }
  if (res.status === 401 && url !== '/api/auth/login') {
    useAdmin.getState().logout();
  }
  if (!res.ok || json?.ok === false) throw new ApiError(json?.error ?? `HTTP ${res.status}`, res.status);
  return json as T;
}

/** API cagrisi + hata bildirimi */
export async function run<T = any>(method: string, url: string, body?: unknown, okText?: string): Promise<T | null> {
  try {
    const r = await api<T>(method, url, body);
    if (okText) useAdmin.getState().toast(okText, 'ok');
    return r;
  } catch (e) {
    useAdmin.getState().toast((e as Error).message, 'err');
    return null;
  }
}

export async function login(password: string): Promise<void> {
  const r = await api<{ token: string }>('POST', '/api/auth/login', { password });
  writeToken(r.token);
  useAdmin.setState({ token: r.token });
  await bootstrap();
}

let socket: Socket | null = null;

export async function bootstrap(): Promise<void> {
  const b = await api<any>('GET', '/api/admin/bootstrap');
  useAdmin.setState({
    ready: true,
    settings: b.settings,
    commands: b.commands,
    giftRules: b.giftRules,
    blocked: b.blocked,
    catalog: b.catalog,
    status: b.status,
    state: b.state,
    halat: b.halat ?? null,
    cuval: b.cuval ?? null,
    stats: b.stats,
    music: b.music,
    feed: b.feed ?? [],
  });
  connectSocket();
}

function connectSocket() {
  if (socket) return;
  const token = useAdmin.getState().token;
  socket = io('/admin', { auth: { token }, transports: ['websocket', 'polling'] });
  socket.on('connect', () => useAdmin.setState({ socketOk: true }));
  socket.on('disconnect', () => useAdmin.setState({ socketOk: false }));
  socket.on('connect_error', (e) => {
    if (e.message === 'yetkisiz') useAdmin.getState().logout();
  });
  socket.on('status', (s: AdminStatus) => useAdmin.setState({ status: s }));
  socket.on('state', (s: GameStateSnapshot) => useAdmin.setState({ state: s }));
  socket.on('halat', (h: HalatSnapshot) => useAdmin.setState({ halat: h }));
  socket.on('cuval', (c: CuvalSnapshot) => useAdmin.setState({ cuval: c }));
  socket.on('stats', (s: SessionStats) => useAdmin.setState({ stats: s }));
  socket.on('settings', (s: Settings) => useAdmin.setState({ settings: s }));
  socket.on('feed', (e: FeedEntry) => {
    const feed = useAdmin.getState().feed;
    useAdmin.setState({ feed: [...feed.slice(-299), e] });
  });
  socket.on('fx', (fx: FxEvent) => {
    if (fx.kind === 'gift') {
      useAdmin.setState({ recentGifts: [fx, ...useAdmin.getState().recentGifts].slice(0, 30) });
    }
  });
}

/** Ayar yamasi gonderir; basariliysa sunucunun dogruladigi tam ayarlari yazar */
export async function patchSettings(patch: Record<string, unknown>, okText?: string): Promise<boolean> {
  const r = await run<{ settings: Settings }>('PUT', '/api/admin/settings', patch, okText);
  if (r) useAdmin.setState({ settings: r.settings });
  return !!r;
}
