import { useEffect, useRef, useState } from 'react';
import type { CuvalChampion, CuvalRunner, CuvalSnapshot } from '@halay/shared';
import { Avatar, Glass, useLongDisconnect } from './hud';
import { useOverlay, type HudItem } from './store';

/* Cuval yarisi yayin ekrani arayuzu. Tasarim olcusu: dikeyde 1080x1920, yatayda 1920x1080. */

const MEDALS = ['#ffd23f', '#d9dde4', '#e0995a'];
const NO_CHAMPIONS: CuvalChampion[] = [];
const ACCENT = '#ff7a1a';
const ACCENT2 = '#e0342b';

/** Sunucu saatine gore simdi (ms); saniyede birkac kez yenilenir */
function useServerNow(c: CuvalSnapshot | null, ms = 200): number {
  const offset = useRef(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (c) offset.current = c.serverTime - Date.now();
  }, [c?.serverTime]);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return Date.now() + offset.current;
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fmtTime(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace('.', ',')} sn`;
}

/** Sira: bitirenler bitis sirasiyla, sonra konuma gore */
export function ranked(runners: CuvalRunner[]): CuvalRunner[] {
  return [...runners].sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || b.pos - a.pos || a.lane - b.lane);
}

const SackIcon = ({ size = 26, color = '#c9ad7d' }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M7 4.5c1.6.9 8.4.9 10 0l-.6 2.2c1.9 2.3 3.1 5.6 3.1 8.6 0 3.7-3.3 5.7-7.5 5.7s-7.5-2-7.5-5.7c0-3 1.2-6.3 3.1-8.6z" fill={color} stroke="#6b4a2b" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M6.2 9.6c3.6.8 8 .8 11.6 0" stroke="#b3261e" strokeWidth="1.6" fill="none" />
  </svg>
);

const FlagIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M5 3v18" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    <path d="M6 4h13l-2.5 4L19 12H6z" fill="#fff" />
    <path d="M6 4h3.2v2.7H6zM12.5 4h3.2v2.7h-3.2zM9.2 6.7h3.3v2.6H9.2zM15.7 6.7h1.7l-.9 1.3.9 1.3h-1.7zM6 9.3h3.2V12H6zM12.5 9.3h3.2V12h-3.2z" fill="#1b1b1b" />
  </svg>
);

/** Ust baslik + durum */
function Header({ c, compact }: { c: CuvalSnapshot; compact: boolean }) {
  const title = useOverlay((s) => s.settings.cuval.title);
  const kw = useOverlay((s) => s.settings.cuval.keywords[0] ?? 'YARIŞ');
  const now = useServerNow(c);
  const left = (c.endsAt - now) / 1000;
  const humans = c.runners.filter((r) => !r.bot).length;
  let chip: { text: string; color: string; pulse?: boolean };
  switch (c.status) {
    case 'lobby':
      chip = { text: `Başlıyor: ${Math.max(0, Math.ceil(left))} sn`, color: '#ffd23f' };
      break;
    case 'countdown':
      chip = { text: 'Hazır ol!', color: '#ffd23f', pulse: true };
      break;
    case 'running':
      chip = { text: fmtClock(left), color: left <= 10 ? '#ff6b6b' : '#ffffff' };
      break;
    case 'finished':
      chip = { text: `Yeni yarış ${Math.max(0, Math.ceil(left))} sn`, color: '#9fe3ff' };
      break;
    default:
      chip = { text: `${kw} yaz, başlasın!`, color: '#ffd23f', pulse: true };
  }
  return (
    <div className="flex items-center gap-3">
      <div
        className={`shrink-0 rounded-[18px] px-5 py-2 font-display font-extrabold leading-none tracking-wide text-white text-outline ${compact ? 'text-[34px]' : 'text-[38px]'}`}
        style={{ background: `linear-gradient(135deg, ${ACCENT}, ${ACCENT2})` }}
      >
        {title}
      </div>
      <div className="min-w-0 flex-1">
        {c.race > 0 && (
          <div className="font-display text-[20px] font-bold uppercase leading-none tracking-wider text-white/60">
            {c.race}. yarış {c.status === 'lobby' && `· ${humans}/${c.lanes} kulvar`}
          </div>
        )}
        <div className={`mt-1 truncate font-display font-extrabold leading-none ${compact ? 'text-[32px]' : 'text-[30px]'} ${chip.pulse ? 'anim-pulse' : ''}`} style={{ color: chip.color, transformOrigin: 'left center' }}>
          {chip.text}
        </div>
      </div>
    </div>
  );
}

function RunnerRow({ r, i, trackM, compact }: { r: CuvalRunner; i: number; trackM: number; compact: boolean }) {
  const p = Math.max(0, Math.min(1, r.pos / trackM));
  const rank = r.place ?? i + 1;
  const h = compact ? 50 : 54;
  return (
    <div className="flex items-center gap-2.5" style={{ height: h, opacity: r.bot ? 0.78 : 1 }}>
      <div className="w-[30px] shrink-0 text-center font-display text-[28px] font-extrabold" style={{ color: MEDALS[rank - 1] ?? 'rgba(255,255,255,0.75)' }}>
        {rank}
      </div>
      <Avatar name={r.displayName} url={r.avatarUrl} size={compact ? 38 : 42} ring={rank === 1 ? '#ffd23f' : r.turbo >= 1 ? '#ffb02e' : 'rgba(255,255,255,0.8)'} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className={`truncate font-display font-bold leading-tight ${compact ? 'text-[25px]' : 'text-[27px]'} ${r.bot ? 'text-white/75' : 'text-white'}`}>{r.displayName}</span>
          {r.bot && <span className="shrink-0 font-display text-[18px] font-semibold text-white/45">köylü</span>}
          {r.turbo >= 1 && !r.place && <span className="shrink-0 font-display text-[19px] font-extrabold text-[#ffb02e]">TURBO</span>}
        </div>
        {/* Ilerleme: cuval simgesi pist boyunca */}
        <div className="relative mt-1 h-[10px] rounded-full bg-white/12">
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-200 ease-linear"
            style={{
              width: `${p * 100}%`,
              background: r.place === 1 ? 'linear-gradient(90deg,#ffd23f,#ffb02e)' : r.bot ? 'linear-gradient(90deg,#8d96a3,#b7bec8)' : `linear-gradient(90deg,${ACCENT},#ffb02e)`,
              boxShadow: r.bot ? undefined : `0 0 10px ${ACCENT}99`,
            }}
          />
        </div>
      </div>
      <div className="w-[96px] shrink-0 text-right font-display text-[23px] font-extrabold leading-none text-white">
        {r.timeMs !== undefined ? (
          <span className="flex items-center justify-end gap-1.5">
            <FlagIcon size={20} />
            {fmtTime(r.timeMs)}
          </span>
        ) : (
          <span className="text-white/75">{Math.floor(r.pos)} m</span>
        )}
      </div>
    </div>
  );
}

/** Kursu (yaris bitince): 1-2-3 */
function Podium({ c, compact }: { c: CuvalSnapshot; compact: boolean }) {
  const order = [1, 0, 2].map((i) => c.podium[i]).filter(Boolean) as CuvalRunner[];
  const size = compact ? 66 : 74;
  return (
    <div className="mt-3 flex items-end justify-center gap-4">
      {order.map((r) => {
        const pl = r.place ?? 1;
        const h = pl === 1 ? 70 : pl === 2 ? 46 : 30;
        return (
          <div key={r.userId} className="flex w-[30%] min-w-0 flex-col items-center">
            <Avatar name={r.displayName} url={r.avatarUrl} size={pl === 1 ? size + 14 : size} ring={MEDALS[pl - 1]} />
            <div className="mt-1 w-full truncate text-center font-display text-[25px] font-extrabold leading-tight text-white">{r.displayName}</div>
            <div className="font-display text-[19px] font-bold text-white/65">{r.timeMs !== undefined ? fmtTime(r.timeMs) : `${Math.floor(r.pos)} m`}</div>
            <div
              className="mt-1 flex w-full items-center justify-center rounded-t-[12px] font-display text-[34px] font-extrabold text-white text-outline"
              style={{ height: h, background: `linear-gradient(180deg, ${MEDALS[pl - 1]}, ${MEDALS[pl - 1]}88)` }}
            >
              {pl}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CuvalBoard({ width = 820, compact = false, max = 6 }: { width?: number; compact?: boolean; max?: number }) {
  const c = useOverlay((s) => s.cuval);
  const kw = useOverlay((s) => s.settings.cuval.keywords[0] ?? 'YARIŞ');
  const hint = useOverlay((s) => s.settings.cuval.joinHint);
  const showHint = useOverlay((s) => s.settings.overlay.showJoinHint);
  const offline = useLongDisconnect();
  if (!c) return null;
  const list = ranked(c.runners);
  // Gercek yariscilar listede onde: koylular yer kalirsa
  const humans = list.filter((r) => !r.bot);
  const shown = [...humans.slice(0, max), ...list.filter((r) => r.bot)].slice(0, max).sort((a, b) => list.indexOf(a) - list.indexOf(b));
  return (
    <Glass className={compact ? 'px-5 pb-4 pt-4' : 'px-6 pb-5 pt-5'} style={{ width }}>
      <Header c={c} compact={compact} />
      {c.status === 'finished' && c.podium.length > 0 ? (
        <Podium c={c} compact={compact} />
      ) : shown.length > 0 ? (
        <div className="mt-3 border-t border-white/10 pt-2">
          {shown.map((r) => (
            <RunnerRow key={r.userId} r={r} i={list.indexOf(r)} trackM={c.trackM} compact={compact} />
          ))}
          {humans.length > max && <div className="pt-1 text-right font-display text-[20px] font-bold text-white/55">+{humans.length - max} yarışçı daha</div>}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3 border-t border-white/10 pt-3 font-display text-[26px] font-bold text-white/80">
          <SackIcon size={40} />
          Çuvalını kap, beğenilerle zıpla, ilk sen var!
        </div>
      )}
      {showHint && (
        <div className="mt-3 flex items-center gap-3">
          <div
            className="anim-pulse truncate rounded-full px-5 py-1.5 font-display text-[26px] font-extrabold leading-tight text-white text-outline"
            style={{ background: `linear-gradient(90deg, ${ACCENT}, ${ACCENT2})`, transformOrigin: 'left center', maxWidth: '72%' }}
          >
            {hint || `${kw} yaz, çuvala gir!`}
          </div>
          {c.waiting > 0 && <div className="shrink-0 font-display text-[22px] font-bold text-[#ffc94a]">{c.waiting} kişi sırada</div>}
        </div>
      )}
      {offline && <div className="mt-2 text-center font-display text-[22px] font-bold text-[#ffb4b4]">Bağlantı bekleniyor…</div>}
    </Glass>
  );
}

/** En cok yaris kazananlar */
export function CuvalChampions({ width = 430, max = 5 }: { width?: number; max?: number }) {
  const champs = useOverlay((s) => s.cuval?.champions ?? NO_CHAMPIONS);
  if (!champs.length) return null;
  return (
    <Glass className="px-4 py-3" style={{ width }}>
      <div className="mb-1.5 flex items-center gap-2 font-display text-[22px] font-extrabold uppercase tracking-wide text-[#ffd23f]">🏆 Şampiyonlar</div>
      {champs.slice(0, max).map((c, i) => (
        <div key={c.userId} className="flex items-center gap-2.5 py-1">
          <div className="w-[22px] shrink-0 text-center font-display text-[24px] font-extrabold" style={{ color: MEDALS[i] ?? '#fff' }}>
            {i + 1}
          </div>
          <Avatar name={c.displayName} url={c.avatarUrl} size={40} ring={i === 0 ? '#ffd23f' : 'rgba(255,255,255,0.85)'} />
          <div className="min-w-0 flex-1 truncate font-display text-[26px] font-bold leading-tight text-white">{c.displayName}</div>
          <div className="shrink-0 font-display text-[24px] font-extrabold text-[#ffd23f]">{c.wins}</div>
        </div>
      ))}
    </Glass>
  );
}

/** Buyuk geri sayim: 3, 2, 1, BASLA! */
export function CuvalCountdown({ size = 260 }: { size?: number }) {
  const c = useOverlay((s) => s.cuval);
  const now = useServerNow(c, 80);
  if (!c) return null;
  let text: string | null = null;
  let key = '';
  if (c.status === 'countdown') {
    const left = c.endsAt - now;
    const n = Math.ceil((left - 500) / 1000);
    text = n >= 1 ? String(Math.min(3, n)) : 'BAŞLA!';
    key = text;
  } else if (c.status === 'running' && now - c.startedAt < 1100) {
    text = 'BAŞLA!';
    key = text;
  }
  if (!text) return null;
  const go = text === 'BAŞLA!';
  return (
    <div key={key} className="anim-pop text-center font-display font-extrabold leading-none text-white" style={{ fontSize: go ? size * 0.62 : size, textShadow: `0 6px 0 rgba(0,0,0,0.35), 0 0 40px ${go ? '#3ddc84' : ACCENT}, 0 0 90px ${go ? '#3ddc84aa' : `${ACCENT}aa`}` }}>
      {text}
    </div>
  );
}

function bannerOf(fx: HudItem['fx']): { top: string; main: string; color: string } | null {
  if (fx.kind !== 'cuval') return null;
  switch (fx.event) {
    case 'race_end':
      return fx.displayName ? { top: `${fx.value ?? ''}. YARIŞIN KAZANANI`, main: fx.displayName, color: '#ffb02e' } : null;
    case 'turbo':
      return { top: `${fx.giftName ?? 'HEDİYE'} • TURBO!`, main: fx.displayName ?? '', color: ACCENT2 };
    default:
      return null;
  }
}

export function CuvalBanner({ maxWidth = 900, skip = [] }: { maxWidth?: number; skip?: string[] }) {
  const banner = useOverlay((s) => s.cuvalBanner);
  const [visible, setVisible] = useState<HudItem | null>(null);
  useEffect(() => {
    if (!banner) return;
    setVisible(banner);
    const t = setTimeout(() => setVisible(null), 4200);
    return () => clearTimeout(t);
  }, [banner]);
  if (!visible) return null;
  if (visible.fx.kind === 'cuval' && skip.includes(visible.fx.event)) return null;
  const c = bannerOf(visible.fx);
  if (!c) return null;
  return (
    <div key={visible.id} className="anim-banner flex flex-col items-center text-center">
      <div className="max-w-[100%] truncate rounded-full px-8 py-2 font-display text-[36px] font-extrabold tracking-[0.06em] text-white text-outline" style={{ background: c.color, maxWidth }}>
        {c.top}
      </div>
      <div className="mt-3 truncate px-4 pb-2 font-display text-[88px] font-extrabold uppercase leading-none text-white" style={{ maxWidth, textShadow: `0 4px 0 rgba(0,0,0,0.35), 0 0 28px ${c.color}, 0 0 60px ${c.color}99` }}>
        {c.main}
      </div>
    </div>
  );
}

/** Son olaylar (yatay ekranda) */
export function CuvalFeed({ width = 430 }: { width?: number }) {
  const feed = useOverlay((s) => s.cuvalFeed);
  const dismiss = useOverlay((s) => s.dismiss);
  useEffect(() => {
    if (!feed.length) return;
    const oldest = feed[0];
    const t = setTimeout(() => dismiss(oldest.id), Math.max(0, 7000 - (Date.now() - oldest.at)));
    return () => clearTimeout(t);
  }, [feed, dismiss]);
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      {feed.map((item) => {
        const fx = item.fx;
        if (fx.kind !== 'cuval') return null;
        const text =
          fx.event === 'join'
            ? 'çuvala girdi'
            : fx.event === 'queued'
              ? 'sıradaki yarışta'
              : `${fx.giftName ?? 'Hediye'}${fx.count && fx.count > 1 ? ` x${fx.count}` : ''}${fx.event === 'turbo' ? ' • TURBO' : ''}`;
        const color = fx.event === 'turbo' ? ACCENT2 : fx.event === 'gift' ? '#ffb02e' : ACCENT;
        return (
          <div key={item.id} className="anim-pop">
            <Glass className="flex items-center gap-3 px-3 py-2" style={{ borderColor: `${color}88` }}>
              <Avatar name={fx.displayName ?? '?'} url={fx.avatarUrl} size={44} ring={color} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[24px] font-extrabold leading-tight text-white">{fx.displayName}</div>
                <div className="truncate font-display text-[20px] font-bold leading-tight" style={{ color }}>
                  {text}
                </div>
              </div>
            </Glass>
          </div>
        );
      })}
    </div>
  );
}
