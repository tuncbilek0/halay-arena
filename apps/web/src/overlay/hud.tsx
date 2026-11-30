import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  type GiftBoardEntry, ACTION_LABELS, FIGURE_LABELS, TAKI_KINDS, type FxEvent } from '@halay/shared';
import { useOverlay, type HudItem } from './store';

/* Yayin ekrani arayuz parcalari. Tasarim olcusu: dikeyde 1080x1920, yatayda 1920x1080. */

function initials(name: string) {
  return Array.from(name.replace(/^[^\p{L}\p{N}]+/u, ''))[0]?.toLocaleUpperCase('tr-TR') ?? '?';
}

function hue(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function Avatar({ name, url, size = 64, ring = 'rgba(255,255,255,0.9)' }: { name: string; url?: string; size?: number; ring?: string }) {
  const [ok, setOk] = useState(true);
  const h = hue(name);
  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full font-display font-extrabold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.48,
        border: `${Math.max(2, size / 22)}px solid ${ring}`,
        background: `linear-gradient(135deg, hsl(${h} 70% 58%), hsl(${(h + 40) % 360} 70% 40%))`,
      }}
    >
      {url && ok ? <img src={url} alt="" className="h-full w-full object-cover" onError={() => setOk(false)} /> : initials(name)}
    </div>
  );
}

const DancerIcon = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="7" cy="4.5" r="2" fill="currentColor" />
    <circle cx="17" cy="4.5" r="2" fill="currentColor" />
    <path d="M4 21l2-7-2-3 3-3 3 3h4l3-3 3 3-2 3 2 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const QueueIcon = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.2" />
    <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const MendilIcon = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M5 3c4 1 10 0 14 2-1 4-1 9 0 14-4-1-9 0-13 2 1-6 1-12-1-18z" fill="#e0102a" stroke="#ffd56b" strokeWidth="1.3" />
  </svg>
);

const HeartIcon = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M12 21s-7.5-4.6-9.5-9.4C1 7.8 3.6 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4 20.4 4 23 7.8 21.5 11.6 19.5 16.4 12 21 12 21z" fill="#ff3b6b" />
  </svg>
);

export const CoinIcon = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="9.5" fill="#f2b632" stroke="#ffe08a" strokeWidth="1.6" />
    <circle cx="12" cy="12" r="6" fill="none" stroke="#b97a0c" strokeWidth="1.3" />
    <path d="M12 8.6l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="#b97a0c" />
  </svg>
);

export const MicIcon = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M5 11a7 7 0 0014 0M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export function Glass({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={`rounded-[28px] border border-white/15 bg-[#0d0f1a]/72 shadow-[0_10px_40px_rgba(0,0,0,0.45)] backdrop-blur-md ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * Baglanti uzun sure kopuksa true. Kisa kopmalar (sunucu yeniden baslatma, ag dalgalanmasi)
 * ve sayfa acilisindaki ilk baglanma izleyiciye gosterilmez.
 */
export function useLongDisconnect(ms = 5000): boolean {
  const connected = useOverlay((s) => s.connected);
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (connected) {
      setLong(false);
      return;
    }
    const t = setTimeout(() => setLong(true), ms);
    return () => clearTimeout(t);
  }, [connected, ms]);
  return long;
}

/** Sayac arttiginda kisa sureli "+N" gostergesi */
function useGain(value: number): { id: number; n: number } | null {
  const prev = useRef<number | null>(null);
  const [gain, setGain] = useState<{ id: number; n: number } | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    // Ilk yuklemede (onceki deger yok) ya da sifirlamada gosterme
    if (p === null || value <= p) return;
    setGain({ id: Date.now(), n: value - p });
    const t = setTimeout(() => setGain(null), 1600);
    return () => clearTimeout(t);
  }, [value]);
  return gain;
}

// ---------------------------------------------------------------------
//  Ust bilgi cubugu
// ---------------------------------------------------------------------
export function TopBar({ compact = false }: { compact?: boolean }) {
  // Kabe tavafinda baslik ve renkler moda ozel (yesil-altin)
  const title = useOverlay((s) =>
    s.settings.mode === 'tavaf'
      ? s.settings.tavaf.title || s.settings.overlay.brandTitle
      : s.settings.mode === 'ramy'
        ? s.settings.ramy.title || s.settings.overlay.brandTitle
        : s.settings.overlay.brandTitle,
  );
  const ritual = useOverlay((s) => s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  const accent = useOverlay((s) => (s.settings.mode === 'tavaf' || s.settings.mode === 'ramy' ? '#1f8a5c' : s.settings.overlay.accentColor));
  const accent2 = ritual ? '#c9a13b' : '#ff8a3b';
  const chain = useOverlay((s) => s.state.chain.length);
  const cap = useOverlay((s) => s.state.capacity);
  const queue = useOverlay((s) => s.state.queue.length);
  const offline = useLongDisconnect();
  const taki = useOverlay((s) => (s.state.taki ? TAKI_KINDS.reduce((a, k) => a + s.state.taki[k], 0) : 0));
  const gain = useGain(taki);
  // Ankara havasinda ve tavafta gelin-damat yok: takı sayaci gosterilmez
  const ankara = useOverlay((s) => s.settings.mode === 'ankara' || s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  const tavafDone = useOverlay((s) => (s.settings.mode === 'tavaf' ? (s.state.tavafDone ?? 0) : s.settings.mode === 'ramy' ? (s.state.ramyDone ?? 0) : -1));
  return (
    <div className="flex items-center gap-4">
      <div
        className="rounded-[22px] px-6 py-3 font-display text-[44px] font-extrabold leading-none tracking-wide text-white text-outline"
        style={{ background: `linear-gradient(135deg, ${accent}, ${accent2})` }}
      >
        {title}
      </div>
      <Glass className="flex items-center gap-5 px-6 py-3 text-white">
        <span className="flex items-center gap-2 font-display text-[40px] font-bold leading-none">
          <span style={{ color: accent }}>
            <DancerIcon />
          </span>
          {chain}
          <span className="text-[28px] text-white/60">/{cap}</span>
        </span>
        {queue > 0 && (
          <span className="flex items-center gap-2 font-display text-[34px] font-bold leading-none text-[#ffc94a]">
            <QueueIcon /> {queue} {!compact && <span className="text-[24px] font-semibold text-white/70">sırada</span>}
          </span>
        )}
        {taki > 0 && !ankara && (
          <span className="relative flex items-center gap-2 font-display text-[34px] font-bold leading-none text-[#ffd36b]">
            <span key={taki} className="anim-pop flex items-center">
              <CoinIcon />
            </span>
            {taki} {!compact && <span className="text-[24px] font-semibold text-white/70">takı</span>}
            {gain && (
              <span key={gain.id} className="anim-float-up pointer-events-none absolute -top-2 left-8 font-display text-[30px] font-extrabold text-[#ffe08a] text-outline">
                +{gain.n}
              </span>
            )}
          </span>
        )}
        {tavafDone > 0 && (
          <span className="flex items-center gap-2 font-display text-[34px] font-bold leading-none text-[#7fe3b4]">
            <span key={tavafDone} className="anim-pop">
              ✓
            </span>
            {tavafDone} {!compact && <span className="text-[24px] font-semibold text-white/70">tamamladı</span>}
          </span>
        )}
        {offline && (
          <span className="flex items-center gap-2 text-[22px] font-semibold text-amber-200/90">
            <span className="h-3 w-3 animate-pulse rounded-full bg-amber-300" />
            yeniden bağlanıyor
          </span>
        )}
      </Glass>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Son katilan / son hediye (kalici bilgi)
// ---------------------------------------------------------------------
const GiftIcon = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect x="3" y="9" width="18" height="12" rx="2" fill="#c56bff" />
    <rect x="2" y="7" width="20" height="4" rx="1.5" fill="#e09bff" />
    <rect x="11" y="7" width="2" height="14" fill="#ffc94a" />
    <path d="M12 7c-2-4-6-4-6-1.5S10 7 12 7zm0 0c2-4 6-4 6-1.5S14 7 12 7z" fill="#ffc94a" />
  </svg>
);

const JoinIcon = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="10" cy="8" r="4" fill="#2ecc71" />
    <path d="M3 21c0-4 3-7 7-7s7 3 7 7" fill="#2ecc71" />
    <path d="M19 7v6M16 10h6" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export function LastInfo({ width = 440, compact = false }: { width?: number; compact?: boolean }) {
  const lastJoin = useOverlay((s) => s.state.lastJoin);
  // TikTok uyumlu modda "son hediye" gosterilmez (otomatik hediye tepkisi yok)
  const lastGift = useOverlay((s) => (s.settings.game.tiktokSafe ? undefined : s.state.lastGift));
  const show = useOverlay((s) => s.settings.overlay.showFeed);
  if (!show || (!lastJoin && !lastGift)) return null;
  if (compact) {
    return (
      <div className="flex items-center gap-4 rounded-full border border-white/10 bg-[#0d0f1a]/65 px-4 py-1.5 text-[21px] leading-tight text-white" style={{ maxWidth: width }}>
        {lastJoin && (
          <span className="flex min-w-0 items-center gap-2">
            <JoinIcon size={22} />
            <span className="truncate font-display font-bold">{lastJoin.displayName}</span>
          </span>
        )}
        {lastGift && (
          <span className="flex min-w-0 items-center gap-2">
            {lastGift.imageUrl ? <img src={lastGift.imageUrl} alt="" className="h-6 w-6 object-contain" /> : <GiftIcon size={22} />}
            <span className="truncate font-display font-bold">
              {lastGift.displayName} · {lastGift.giftName} ×{lastGift.count}
            </span>
          </span>
        )}
      </div>
    );
  }
  return (
    <Glass className="space-y-1.5 px-5 py-3" style={{ width }}>
      {lastGift && (
        <div className="flex items-center gap-3 text-[24px] leading-tight text-white">
          {lastGift.imageUrl ? <img src={lastGift.imageUrl} alt="" className="h-7 w-7 object-contain" /> : <GiftIcon />}
          <span className="shrink-0 font-semibold text-white/60">Son hediye</span>
          <span className="truncate font-display font-bold">
            {lastGift.displayName} · {lastGift.giftName} ×{lastGift.count}
          </span>
        </div>
      )}
      {lastJoin && (
        <div className="flex items-center gap-3 text-[24px] leading-tight text-white">
          <JoinIcon />
          <span className="shrink-0 font-semibold text-white/60">Son katılan</span>
          <span className="truncate font-display font-bold">{lastJoin.displayName}</span>
        </div>
      )}
    </Glass>
  );
}

const SpoonIcon = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <g transform="rotate(-28 12 12)">
      <ellipse cx="12" cy="5.2" rx="2.6" ry="3.6" fill="#b97a3e" stroke="#5a3300" strokeWidth="1" />
      <rect x="11.2" y="8.4" width="1.6" height="12.5" rx="0.8" fill="#b97a3e" stroke="#5a3300" strokeWidth="0.8" />
    </g>
    <g transform="rotate(28 12 12)">
      <ellipse cx="12" cy="5.2" rx="2.6" ry="3.6" fill="#d39a5a" stroke="#5a3300" strokeWidth="1" />
      <rect x="11.2" y="8.4" width="1.6" height="12.5" rx="0.8" fill="#d39a5a" stroke="#5a3300" strokeWidth="0.8" />
    </g>
  </svg>
);

/** Ankara havasi: ortada kasikla oynayan iki kisi */
function CenterCard({ maxName }: { maxName: number }) {
  const ids = useOverlay((s) => s.center);
  const chain = useOverlay((s) => s.state.chain);
  const people = ids.map((id) => chain.find((p) => p.userId === id)).filter((p): p is NonNullable<typeof p> => !!p);
  if (people.length === 0) return null;
  const [a, b] = people;
  return (
    <div key={ids.join('|')} className="anim-pop">
      <div className="flex items-center gap-3 rounded-[30px] p-2 pr-6 shadow-[0_10px_40px_rgba(0,0,0,0.45)]" style={{ background: 'linear-gradient(135deg, #ffe08a, #e09a12)' }}>
        <div className="flex shrink-0">
          <Avatar name={a.displayName} url={a.avatarUrl} size={76} ring="#fff6d0" />
          {b && (
            <div className="-ml-5">
              <Avatar name={b.displayName} url={b.avatarUrl} size={76} ring="#ff7ab8" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-display text-[22px] font-extrabold uppercase leading-none tracking-wider text-[#5a3300]">
            <SpoonIcon size={26} /> Ortada oynuyor
          </div>
          <div className="truncate font-display text-[36px] font-extrabold leading-tight text-[#2b1700]" style={{ maxWidth: maxName }}>
            {a.displayName}
          </div>
          {b && (
            <div className="truncate font-display text-[30px] font-extrabold leading-tight text-[#7a1040]" style={{ maxWidth: maxName }}>
              & {b.displayName}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Halay basi karti (Ankara havasinda: ortada oynayanlar)
// ---------------------------------------------------------------------
export function LeaderCard({ maxName = 460 }: { maxName?: number }) {
  const leaderId = useOverlay((s) => s.state.leaderId);
  const leader = useOverlay((s) => s.state.chain.find((p) => p.userId === s.state.leaderId));
  const show = useOverlay((s) => s.settings.overlay.showLeaderCard);
  const ankara = useOverlay((s) => s.settings.mode === 'ankara');
  const tavaf = useOverlay((s) => s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  if (tavaf) return null;
  if (show && ankara) return <CenterCard maxName={maxName - 60} />;
  if (!show || !leader) return null;
  return (
    <div key={leaderId} className="anim-pop">
      <div className="flex items-center gap-4 rounded-[30px] p-2 pr-7 shadow-[0_10px_40px_rgba(0,0,0,0.45)]" style={{ background: 'linear-gradient(135deg, #ffe08a, #e09a12)' }}>
        <Avatar name={leader.displayName} url={leader.avatarUrl} size={86} ring="#fff6d0" />
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-display text-[24px] font-extrabold uppercase leading-none tracking-wider text-[#5a3300]">
            <MendilIcon size={28} /> Halay başı
          </div>
          <div className="truncate font-display text-[46px] font-extrabold leading-tight text-[#2b1700]" style={{ maxWidth: maxName }}>
            {leader.displayName}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Katilim cagrisi
// ---------------------------------------------------------------------
export function JoinHint({ compact = false }: { compact?: boolean }) {
  const hint = useOverlay((s) =>
    s.settings.mode === 'ankara'
      ? s.settings.ankara.joinHint
      : s.settings.mode === 'tavaf'
        ? s.settings.tavaf.joinHint
        : s.settings.mode === 'ramy'
          ? s.settings.ramy.joinHint
          : s.settings.overlay.joinHint,
  );
  const show = useOverlay((s) => s.settings.overlay.showJoinHint);
  const tavaf = useOverlay((s) => s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  const accent = useOverlay((s) => (s.settings.mode === 'tavaf' || s.settings.mode === 'ramy' ? '#1f8a5c' : s.settings.overlay.accentColor));
  if (!show || !hint) return null;
  return (
    <div className="anim-pulse" style={{ transformOrigin: compact ? 'left center' : 'center' }}>
      <div
        className={`relative overflow-hidden rounded-full font-display font-extrabold leading-tight text-white text-outline shadow-[0_8px_30px_rgba(0,0,0,0.4)] ${
          compact ? 'max-w-[520px] px-6 py-2.5 text-[30px]' : 'px-10 py-4 text-[46px]'
        }`}
        style={{ background: `linear-gradient(90deg, ${accent}, ${tavaf ? '#2bb07a' : '#ff8a3b'})` }}
      >
        <div className="shine absolute inset-0" />
        <span className="relative">{hint}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Begeni sayaci
// ---------------------------------------------------------------------
export function LikeMeter({ width = 520 }: { width?: number }) {
  const m = useOverlay((s) => s.state.likeMeter);
  const show = useOverlay((s) => s.settings.overlay.showLikeMeter && s.settings.likes.enabled && s.settings.mode !== 'tavaf' && s.settings.mode !== 'ramy');
  const action = useOverlay((s) => s.settings.likes.action);
  if (!show) return null;
  const pct = Math.min(100, (m.value / Math.max(1, m.target)) * 100);
  return (
    <Glass className="flex items-center gap-3 px-5 py-3" style={{ width }}>
      <HeartIcon />
      <div className="flex-1">
        <div className="mb-1 flex justify-between text-[20px] font-semibold text-white/80">
          <span>Beğeni hedefi → {ACTION_LABELS[action]}</span>
          <span>
            {m.value}/{m.target}
          </span>
        </div>
        <div className="h-4 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#ff3b6b,#ffc94a)' }} />
        </div>
      </div>
    </Glass>
  );
}

// ---------------------------------------------------------------------
//  Bildirim akisi
// ---------------------------------------------------------------------
function FeedCard({ item }: { item: HudItem }) {
  const dismiss = useOverlay((s) => s.dismiss);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setLeaving(true), 4200);
    const b = setTimeout(() => dismiss(item.id), 4600);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [item.id, dismiss]);
  const fx = item.fx;
  const mode = useOverlay((st) => st.settings.mode);
  let icon: ReactNode = null;
  let title = '';
  let sub = '';
  let color = '#2ecc71';
  let avatar: { name: string; url?: string } | null = null;
  switch (fx.kind) {
    case 'join':
      title = fx.displayName;
      sub =
        mode === 'tavaf'
          ? 'tavafa başladı'
          : mode === 'ramy'
          ? 'taşlamaya başladı'
          : mode === 'ankara'
          ? 'oyuna katıldı!'
          : fx.cheer === 'drum'
            ? 'davulla halaya katıldı!'
            : fx.cheer === 'zurna'
              ? 'zurnayla halaya katıldı!'
              : 'halaya katıldı!';
      avatar = { name: fx.displayName, url: fx.avatarUrl };
      color = '#2ecc71';
      break;
    case 'queued':
      title = fx.displayName;
      sub = `sırada · ${fx.position}. sıra`;
      avatar = { name: fx.displayName };
      color = '#ffc94a';
      break;
    case 'gift':
      title = fx.displayName;
      sub = `${fx.giftName} ×${fx.count}`;
      avatar = { name: fx.displayName };
      icon = fx.imageUrl ? <img src={fx.imageUrl} className="h-14 w-14 object-contain" alt="" /> : <GiftIcon size={48} />;
      color = fx.tier === 'small' ? '#ff6fa8' : fx.tier === 'medium' ? '#c56bff' : '#ffc94a';
      break;
    case 'follow':
      title = fx.displayName;
      sub = 'takip etti';
      avatar = { name: fx.displayName };
      color = '#3bd3ff';
      break;
    case 'share':
      title = fx.displayName;
      sub = 'yayını paylaştı';
      avatar = { name: fx.displayName };
      color = '#7cff6b';
      break;
    default:
      return null;
  }
  return (
    <div className={leaving ? 'anim-out' : 'anim-pop'}>
      <Glass className="flex items-center gap-4 py-2.5 pl-2.5 pr-6" style={{ borderColor: `${color}66` }}>
        {avatar && <Avatar name={avatar.name} url={avatar.url} size={64} ring={color} />}
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[34px] font-extrabold leading-tight text-white">{title}</div>
          <div className="truncate text-[24px] font-semibold leading-tight" style={{ color }}>
            {sub}
          </div>
        </div>
        {icon}
      </Glass>
    </div>
  );
}

const BOARD_MEDALS = ['#ffd23f', '#d9dde4', '#e0995a'];
const NO_BOARD: GiftBoardEntry[] = [];

function fmtCoins(n: number): string {
  return n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace('.', ',')}B` : n.toLocaleString('tr-TR');
}

/** En cok hediye gonderenler (bu yayin): rekabet icin; Ankara havasinda 1.'si ortada oynar */
export function GiftBoard({ width = 370, max = 3, compact = false }: { width?: number; max?: number; compact?: boolean }) {
  const board = useOverlay((s) => s.state.giftBoard ?? NO_BOARD);
  const show = useOverlay(
    (s) => s.settings.overlay.showGiftBoard !== false && !s.settings.game.tiktokSafe && s.settings.mode !== 'tavaf' && s.settings.mode !== 'ramy',
  );
  const centerStar = useOverlay((s) => s.settings.mode === 'ankara' && s.settings.ankara.topGifterCenter !== false);
  const topId = board[0]?.userId;
  // Bosken gizli: "hediye gonder" turu cagri yazilmaz (TikTok organik olmayan hediye talebi kurali)
  if (!show || board.length === 0) return null;
  const rows = board.slice(0, max);
  const av = compact ? 36 : 42;
  return (
    <Glass className={compact ? 'px-3.5 pb-2.5 pt-2.5' : 'px-4 pb-3 pt-3'} style={{ width }}>
      <div className={`mb-1 flex items-center gap-2 font-display font-extrabold uppercase tracking-wide text-[#ffd23f] ${compact ? 'text-[20px]' : 'text-[22px]'}`}>
        <span>🎁</span>
        <span className="truncate">Hediye sıralaması</span>
      </div>
      {rows.map((e, i) => (
          <div key={e.userId} className="flex items-center gap-2" style={{ height: compact ? 44 : 50 }}>
            <div className="w-[22px] shrink-0 text-center font-display text-[24px] font-extrabold" style={{ color: BOARD_MEDALS[i] ?? '#fff' }}>
              {i + 1}
            </div>
            <span key={i === 0 ? topId : e.userId} className={i === 0 ? 'anim-pop' : ''}>
              <Avatar name={e.displayName} url={e.avatarUrl} size={av} ring={BOARD_MEDALS[i] ?? 'rgba(255,255,255,0.8)'} />
            </span>
            <div className="min-w-0 flex-1">
              <div className={`truncate font-display font-bold leading-tight text-white ${compact ? 'text-[23px]' : 'text-[25px]'}`}>{e.displayName}</div>
              {i === 0 && centerStar && <div className="font-display text-[16px] font-extrabold uppercase leading-none tracking-wide text-[#ffd23f]">★ Ortada oynuyor</div>}
            </div>
            <div className={`flex shrink-0 items-center gap-1 font-display font-extrabold text-[#ffd36b] ${compact ? 'text-[21px]' : 'text-[23px]'}`}>
              <CoinIcon size={compact ? 20 : 22} />
              {fmtCoins(e.coins)}
            </div>
          </div>
        ))}
    </Glass>
  );
}

export function Feed({ width = 520, max = 4 }: { width?: number; max?: number }) {
  const feed = useOverlay((s) => s.feed);
  const show = useOverlay((s) => s.settings.overlay.showFeed);
  if (!show) return null;
  return (
    <div className="flex flex-col gap-3" style={{ width }}>
      {feed.slice(-max).map((it) => (
        <FeedCard key={it.id} item={it} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
//  Buyuk afis (halay basi, buyuk hediye, sahne sovu)
// ---------------------------------------------------------------------
function bannerContent(fx: FxEvent, ankara = false, tavaf = false): { top: string; main: string; color: string } | null {
  if (tavaf) {
    // Kabe tavafi: yalnizca sakin bantlar (tamamlama ve buyuk hediyeye tesekkur)
    if (fx.kind === 'tavaf') return { top: 'TAVAFINI TAMAMLADI · ALLAH KABUL ETSİN', main: fx.displayName, color: '#3fbf8f' };
    if (fx.kind === 'ramy') return { top: 'TAŞLAMAYI TAMAMLADI · ALLAH KABUL ETSİN', main: fx.displayName, color: '#3fbf8f' };
    if (fx.kind === 'gift') return { top: `${fx.giftName} · Allah razı olsun`, main: fx.displayName, color: '#3fbf8f' };
    return null;
  }
  switch (fx.kind) {
    case 'leader':
      return { top: ankara ? 'MEYDANIN YILDIZI' : 'YENİ HALAY BAŞI', main: fx.displayName, color: '#ffc94a' };
    case 'gift':
      return { top: `${fx.giftName} ×${fx.count}`, main: fx.displayName, color: fx.tier === 'huge' ? '#ffc94a' : '#c56bff' };
    case 'effect':
      if (fx.effect.action === 'stage_show') return { top: 'SAHNE ŞOVU', main: fx.effect.displayName ?? 'Herkes için!', color: '#ff3b5c' };
      if (fx.effect.action === 'couple_dance') return ankara ? null : { top: 'GELİN & DAMAT', main: 'meydanda!', color: '#ff7ab8' };
      return null;
    case 'likeMeter':
      return { top: 'BEĞENİ HEDEFİ DOLDU', main: 'Tempo yükseliyor!', color: '#ff3b6b' };
    default:
      return null;
  }
}

export function Banner({ maxWidth = 960 }: { maxWidth?: number }) {
  const ankara = useOverlay((s) => s.settings.mode === 'ankara');
  const tavaf = useOverlay((s) => s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  const banner = useOverlay((s) => s.banner);
  const [visible, setVisible] = useState<HudItem | null>(null);
  useEffect(() => {
    if (!banner) return;
    setVisible(banner);
    const t = setTimeout(() => setVisible(null), 4200);
    return () => clearTimeout(t);
  }, [banner]);
  if (!visible) return null;
  const c = bannerContent(visible.fx, ankara, tavaf);
  if (!c) return null;
  return (
    <div key={visible.id} className="anim-banner flex flex-col items-center text-center">
      <div className="rounded-full px-8 py-2 font-display text-[40px] font-extrabold tracking-[0.12em] text-[#1b1000]" style={{ background: c.color }}>
        {c.top}
      </div>
      <div
        className="mt-3 truncate px-4 pb-2 font-display text-[92px] font-extrabold leading-none text-white"
        style={{ maxWidth, textShadow: `0 4px 0 rgba(0,0,0,0.35), 0 0 28px ${c.color}, 0 0 60px ${c.color}99` }}
      >
        {c.main}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Etkin efekt rozetleri (figur, tempo, davul sovu...)
// ---------------------------------------------------------------------
export function EffectBadges() {
  const effects = useOverlay((s) => s.state.effects);
  const tavaf = useOverlay((s) => s.settings.mode === 'tavaf' || s.settings.mode === 'ramy');
  const visible = effects.filter((e) => e.lane === 'chain' || e.lane === 'musician');
  if (visible.length === 0 || tavaf) return null;
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {visible.map((e) => (
        <div key={e.id} className="anim-pop">
          <Glass className="px-5 py-2 font-display text-[30px] font-bold text-white">
            {e.action === 'figure' ? FIGURE_LABELS[e.variant ?? ''] ?? 'Figür' : ACTION_LABELS[e.action]}
            {e.displayName && e.displayName !== 'Topluluk' && <span className="ml-2 text-[#ffc94a]">· {e.displayName}</span>}
          </Glass>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
//  Spiker altyazisi
// ---------------------------------------------------------------------
export function Announcer({ width = 980, compact = false }: { width?: number; compact?: boolean }) {
  const a = useOverlay((s) => s.announce);
  const enabled = useOverlay((s) => s.settings.announcer.enabled);
  if (!a || !enabled) return null;
  return (
    <div key={a.id} className="anim-ticker" style={{ width }}>
      <Glass className={`flex items-center ${compact ? 'gap-3 px-4 py-3' : 'gap-4 px-6 py-4'}`}>
        <span className={`flex shrink-0 items-center justify-center rounded-full bg-[#ff3b5c] text-white ${compact ? 'h-11 w-11' : 'h-14 w-14'}`}>
          <MicIcon size={compact ? 24 : 30} />
        </span>
        <span className={`font-display font-bold leading-tight text-white ${compact ? 'text-[28px]' : 'text-[36px]'}`}>{a.text}</span>
      </Glass>
    </div>
  );
}

// ---------------------------------------------------------------------
//  TikTok guvenli alan kilavuzu (kurulum icin)
// ---------------------------------------------------------------------
export function SafeAreaGuides({ portrait }: { portrait: boolean }) {
  const show = useOverlay((s) => s.settings.overlay.showSafeArea);
  if (!show) return null;
  const box = (style: CSSProperties, label: string) => (
    <div className="absolute flex items-start justify-center border-4 border-dashed border-red-500/80 bg-red-500/15 pt-2 text-[22px] font-bold text-red-100" style={style}>
      {label}
    </div>
  );
  return portrait ? (
    <>
      {box({ left: 0, top: 0, width: 1080, height: 270 }, 'TikTok üst bar (yayıncı, lig, galeri)')}
      {box({ left: 0, top: 270, width: 110, bottom: 720 }, 'Telefonda kesilir')}
      {box({ right: 0, top: 270, width: 110, bottom: 860 }, 'Telefonda kesilir')}
      {box({ left: 0, bottom: 0, width: 1080, height: 300 }, 'Yorum yazma alanı')}
      {box({ left: 0, bottom: 300, width: 760, height: 420 }, 'Yorumlar / hediye bildirimleri')}
      {box({ right: 0, bottom: 300, width: 150, height: 560 }, 'Butonlar')}
    </>
  ) : (
    <>
      {box({ left: 0, top: 0, width: 1920, height: 110 }, 'Üst bar')}
      {box({ left: 0, bottom: 0, width: 700, height: 420 }, 'Yorumlar')}
    </>
  );
}
