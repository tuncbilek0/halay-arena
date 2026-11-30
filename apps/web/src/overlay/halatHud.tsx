import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FxEvent, HalatSnapshot, HalatTeamId, HalatTeamState } from '@halay/shared';
import { Avatar, Glass, MicIcon, useLongDisconnect } from './hud';
import { useOverlay, type HudItem } from './store';

/* Halat cekme yayin ekrani arayuzu. Tasarim olcusu: dikeyde 1080x1920, yatayda 1920x1080. */

const TEAMS: HalatTeamId[] = ['red', 'blue'];
const MEDALS = ['#ffd23f', '#d9dde4', '#e0995a'];

function mix(hex: string, to: string, t: number): string {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(to.slice(1), 16);
  const c = (s: number) => Math.round(((a >> s) & 255) + ((((b >> s) & 255) - ((a >> s) & 255)) * t));
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

/** Sunucu saatine gore kalan sure (sn); saniyede birkac kez yenilenir */
function useRemaining(h: HalatSnapshot | null): number {
  const offset = useRef(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (h) offset.current = h.serverTime - Date.now();
  }, [h?.serverTime]);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  if (!h || (h.status !== 'running' && h.status !== 'won')) return 0;
  return Math.max(0, (h.endsAt - (Date.now() + offset.current)) / 1000);
}

function fmt(sec: number): string {
  const s = Math.ceil(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const PeopleIcon = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
    <circle cx="9" cy="7.5" r="3.4" />
    <path d="M2.5 20c.4-4 3.1-6.5 6.5-6.5s6.1 2.5 6.5 6.5z" />
    <circle cx="17" cy="8.5" r="2.7" opacity="0.75" />
    <path d="M15.4 13.7c3.3-.6 5.8 1.7 6.1 5.3h-4.6c-.2-2-.7-3.8-1.5-5.3z" opacity="0.75" />
  </svg>
);

const BoltIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M13.5 2 4.5 13.5h6L9.5 22l9-11.5h-6z" fill="#ffd23f" stroke="#7a5200" strokeWidth="1" strokeLinejoin="round" />
  </svg>
);

/** Bilek guresi: kenetli yumruk */
const FistIcon = ({ size = 40 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path
      d="M7 9.5c0-1.2.9-2 2-2h7.2c1.5 0 2.8 1.2 2.8 2.8v3.9c0 3-2.4 5.3-5.3 5.3h-1.5C9.4 19.5 7 17.2 7 14.4z"
      fill="#ffc21a"
      stroke="#6b4300"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    <path d="M10 7.6v4M13 7.6v4M16 7.6v4" stroke="#6b4300" strokeWidth="1.1" strokeLinecap="round" />
    <path d="M7 12.2c-1.4 0-2.5-.9-2.5-2.1S5.6 8 7 8" fill="none" stroke="#6b4300" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

const FlagIcon = ({ size = 40 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24">
    <path d="M12 3c-1.6 0-2.4 1-2.4 2 0 .8.5 1.4 1.2 1.7L8.4 21h7.2l-2.4-14.3c.7-.3 1.2-.9 1.2-1.7 0-1-.8-2-2.4-2z" fill="#ffc21a" stroke="#6b4300" strokeWidth="1.2" strokeLinejoin="round" />
    <rect x="9.6" y="12" width="4.8" height="1.6" fill="#fff" />
    <rect x="9.3" y="15.4" width="5.4" height="1.6" fill="#fff" />
  </svg>
);

// ---------------------------------------------------------------------
//  Skor tablosu: takimlar, skor, tur, sure ve bayrak cubugu
// ---------------------------------------------------------------------
/** Skor kartinin icinde kucuk "en cok guc verenler" satirlari (dikey ekranda yer kazanmak icin) */
function TopLines({ t, max, align }: { t: HalatTeamState; max: number; align: 'left' | 'right' }) {
  const list = t.members.filter((m) => m.power > 0).slice(0, max);
  return (
    <div className="min-w-0 flex-1">
      {list.length === 0 ? (
        <div className={`font-display text-[21px] font-bold leading-[40px] text-white/50 ${align === 'right' ? 'text-right' : ''}`}>Güç ver, adın burada!</div>
      ) : (
        list.map((m, i) => (
          <div key={m.userId} className={`flex h-[40px] items-center gap-2 ${align === 'right' ? 'flex-row-reverse' : ''}`}>
            <div className="w-[18px] shrink-0 text-center font-display text-[22px] font-extrabold" style={{ color: MEDALS[i] ?? '#fff' }}>
              {i + 1}
            </div>
            <Avatar name={m.displayName} url={m.avatarUrl} size={32} ring={i === 0 ? '#ffd23f' : 'rgba(255,255,255,0.8)'} />
            <div className={`min-w-0 flex-1 truncate font-display text-[25px] font-bold leading-tight text-white ${align === 'right' ? 'text-right' : ''}`}>{m.displayName}</div>
            <div className="shrink-0 font-display text-[23px] font-extrabold text-[#ffd23f]">{m.power}</div>
          </div>
        ))
      )}
    </div>
  );
}

export function HalatScoreboard({ width = 820, compact = false, top = 0 }: { width?: number; compact?: boolean; top?: number }) {
  const h = useOverlay((s) => s.halat);
  const bilek = useOverlay((s) => s.settings.mode === 'bilek');
  const keywords = useOverlay((s) => s.settings.halat.teams);
  const showHint = useOverlay((s) => s.settings.overlay.showJoinHint);
  const remaining = useRemaining(h);
  const offline = useLongDisconnect();
  if (!h) return null;
  const pos = (h.rope + 1) / 2; // 0: kirmizi cizgi, 1: mavi cizgi
  const lead: HalatTeamId | null = h.rope < -0.02 ? 'red' : h.rope > 0.02 ? 'blue' : null;
  const leadColor = lead ? h.teams[lead].color : '#ffffff';
  const nameSize = compact ? 32 : 38;
  const scoreSize = compact ? 54 : 72;

  const team = (t: HalatTeamState, side: 'left' | 'right') => (
    <div className={`flex min-w-0 flex-1 items-center gap-3 ${side === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      <div
        className="flex shrink-0 items-center justify-center rounded-[20px] font-display font-extrabold leading-none text-white text-outline"
        style={{ width: scoreSize * 1.25, height: scoreSize * 1.25, fontSize: scoreSize, background: `linear-gradient(160deg, ${t.color}, ${mix(t.color, '#000000', 0.45)})`, boxShadow: `0 0 26px ${t.color}88` }}
      >
        {t.score}
      </div>
      <div className="min-w-0">
        <div className="truncate font-display font-extrabold uppercase leading-none text-white text-outline" style={{ fontSize: nameSize }}>
          {t.name}
        </div>
        <div className={`mt-1.5 flex items-center gap-2 font-display text-[24px] font-bold text-white/85 ${side === 'right' ? 'justify-end' : ''}`}>
          <PeopleIcon size={24} />
          <span>{t.count}</span>
        </div>
      </div>
    </div>
  );

  let center: ReactNode;
  if (h.status === 'waiting') {
    center = <div className="font-display text-[26px] font-extrabold leading-tight text-[#ffd23f]">TAKIM<br />SEÇİN</div>;
  } else if (h.status === 'won') {
    center = (
      <>
        <div className="font-display text-[22px] font-bold uppercase tracking-wider text-white/70">Yeni tur</div>
        <div className="font-display text-[44px] font-extrabold leading-none text-white">{fmt(remaining)}</div>
      </>
    );
  } else {
    center = (
      <>
        <div className="font-display text-[22px] font-bold uppercase tracking-wider text-white/70">{h.round}. Tur</div>
        <div className={`font-display text-[46px] font-extrabold leading-none ${remaining <= 15 ? 'text-[#ff5a5a]' : 'text-white'}`}>{fmt(remaining)}</div>
      </>
    );
  }

  return (
    <Glass className={compact ? 'px-5 pb-4 pt-4' : 'px-6 pb-5 pt-5'} style={{ width }}>
      <div className="flex items-center gap-3">
        {team(h.teams.red, 'left')}
        <div className="flex w-[150px] shrink-0 flex-col items-center text-center">{center}</div>
        {team(h.teams.blue, 'right')}
      </div>

      {/* Bayrak cubugu: uclar takim cizgileri, bayrak ipin ortasi */}
      <div className="relative mt-4 h-[46px]">
        <div className="absolute inset-x-0 top-1/2 h-[18px] -translate-y-1/2 overflow-hidden rounded-full bg-white/12 ring-1 ring-white/20">
          <div className="absolute inset-y-0 left-0 w-[7%]" style={{ background: h.teams.red.color }} />
          <div className="absolute inset-y-0 right-0 w-[7%]" style={{ background: h.teams.blue.color }} />
          {/* Ortadan bayraga kadar: ipi ceken takimin rengi */}
          <div
            className="absolute inset-y-0 transition-[left,width] duration-200 ease-linear"
            style={{
              left: `${Math.min(pos, 0.5) * 100}%`,
              width: `${Math.abs(pos - 0.5) * 100}%`,
              background: `linear-gradient(90deg, ${leadColor}cc, ${leadColor})`,
              boxShadow: `0 0 18px ${leadColor}`,
            }}
          />
          <div className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-white/80" />
        </div>
        <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-[left] duration-200 ease-linear" style={{ left: `${pos * 100}%` }}>
          {bilek ? <FistIcon size={46} /> : <FlagIcon size={46} />}
        </div>
      </div>

      {/* Anlik cekis gucu */}
      <div className="mt-2 flex items-center gap-4">
        {TEAMS.map((t) => (
          <div key={t} className={`flex flex-1 items-center gap-2 ${t === 'blue' ? 'flex-row-reverse' : ''}`}>
            <BoltIcon size={22} />
            <div className="relative h-[10px] flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className={`absolute inset-y-0 transition-[width] duration-200 ${t === 'blue' ? 'right-0' : 'left-0'}`}
                style={{ width: `${Math.round(h.teams[t].pull * 100)}%`, background: h.teams[t].color, boxShadow: `0 0 10px ${h.teams[t].color}` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Katilim ipucu: her takimin altinda kendi anahtar kelimesi */}
      {showHint && (
        <div className="mt-3 flex items-center justify-between gap-3">
          {TEAMS.map((t) => (
            <div
              key={t}
              className={`anim-pulse rounded-full px-5 py-1.5 font-display text-[26px] font-extrabold leading-tight text-white text-outline ${t === 'blue' ? 'ml-auto' : ''}`}
              style={{ background: `linear-gradient(90deg, ${h.teams[t].color}, ${mix(h.teams[t].color, '#000000', 0.3)})`, transformOrigin: t === 'red' ? 'left center' : 'right center' }}
            >
              {keywords[t].keywords[0]} yaz
            </div>
          ))}
        </div>
      )}
      {top > 0 && (
        <div className="mt-3 flex items-stretch gap-4 border-t border-white/10 pt-2">
          <TopLines t={h.teams.red} max={top} align="left" />
          <div className="w-px shrink-0 bg-white/15" />
          <TopLines t={h.teams.blue} max={top} align="right" />
        </div>
      )}
      {offline && <div className="mt-2 text-center font-display text-[22px] font-bold text-[#ffb4b4]">Bağlantı bekleniyor…</div>}
    </Glass>
  );
}

// ---------------------------------------------------------------------
//  Takimin en cok guc verenleri
// ---------------------------------------------------------------------
export function HalatTopList({ team, width = 400, max = 3, align = 'left' }: { team: HalatTeamId; width?: number; max?: number; align?: 'left' | 'right' }) {
  const t = useOverlay((s) => s.halat?.teams[team]);
  if (!t) return null;
  const list = t.members.filter((m) => m.power > 0).slice(0, max);
  return (
    <Glass className="px-4 py-3" style={{ width, borderColor: `${t.color}66` }}>
      <div className={`mb-1.5 flex items-center gap-2 font-display text-[22px] font-extrabold uppercase tracking-wide ${align === 'right' ? 'flex-row-reverse' : ''}`} style={{ color: mix(t.color, '#ffffff', 0.35) }}>
        <BoltIcon size={20} />
        <span className="truncate">{t.name} • En güçlüler</span>
      </div>
      {list.length === 0 ? (
        <div className={`py-1 font-display text-[22px] font-bold text-white/60 ${align === 'right' ? 'text-right' : ''}`}>Yorum ve beğeniyle güç ver!</div>
      ) : (
        list.map((m, i) => (
          <div key={m.userId} className={`flex items-center gap-2.5 py-1 ${align === 'right' ? 'flex-row-reverse' : ''}`}>
            <div className="w-[22px] shrink-0 text-center font-display text-[24px] font-extrabold" style={{ color: MEDALS[i] ?? '#fff' }}>
              {i + 1}
            </div>
            <Avatar name={m.displayName} url={m.avatarUrl} size={40} ring={i === 0 ? '#ffd23f' : 'rgba(255,255,255,0.85)'} />
            <div className={`min-w-0 flex-1 truncate font-display text-[26px] font-bold leading-tight text-white ${align === 'right' ? 'text-right' : ''}`}>{m.displayName}</div>
            <div className="shrink-0 font-display text-[24px] font-extrabold text-[#ffd23f]">{m.power}</div>
          </div>
        ))
      )}
    </Glass>
  );
}

// ---------------------------------------------------------------------
//  Bant: tur sonu, tur basi, buyuk hediye
// ---------------------------------------------------------------------
function bannerOf(fx: FxEvent, h: HalatSnapshot | null): { top: string; main: string; color: string } | null {
  if (fx.kind !== 'halat') return null;
  const team = fx.team && h ? h.teams[fx.team] : null;
  switch (fx.event) {
    case 'round_end':
      return team ? { top: `${fx.value ?? ''}. TUR BİTTİ`, main: `${team.name} KAZANDI!`, color: team.color } : { top: 'SÜRE DOLDU', main: 'BERABERE!', color: '#ffd23f' };
    case 'round_start':
      return { top: 'HAZIR OL', main: `${fx.value ?? ''}. TUR BAŞLADI!`, color: '#ffd23f' };
    case 'surge':
      return team ? { top: `${fx.giftName ?? 'HEDİYE'} • ${team.name} takımına dev güç!`, main: fx.displayName ?? '', color: team.color } : null;
    default:
      return null;
  }
}

export function HalatBanner({ maxWidth = 900 }: { maxWidth?: number }) {
  const banner = useOverlay((s) => s.halatBanner);
  const h = useOverlay((s) => s.halat);
  const [visible, setVisible] = useState<HudItem | null>(null);
  useEffect(() => {
    if (!banner) return;
    setVisible(banner);
    const t = setTimeout(() => setVisible(null), 4200);
    return () => clearTimeout(t);
  }, [banner]);
  if (!visible) return null;
  const c = bannerOf(visible.fx, h);
  if (!c) return null;
  return (
    <div key={visible.id} className="anim-banner flex flex-col items-center text-center">
      <div className="max-w-[100%] truncate rounded-full px-8 py-2 font-display text-[36px] font-extrabold tracking-[0.06em] text-white text-outline" style={{ background: c.color, maxWidth }}>
        {c.top}
      </div>
      <div
        className="mt-3 truncate px-4 pb-2 font-display text-[88px] font-extrabold uppercase leading-none text-white"
        style={{ maxWidth, textShadow: `0 4px 0 rgba(0,0,0,0.35), 0 0 28px ${c.color}, 0 0 60px ${c.color}99` }}
      >
        {c.main}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
//  Son olaylar (yatay ekranda)
// ---------------------------------------------------------------------
export function HalatFeed({ width = 460 }: { width?: number }) {
  const feed = useOverlay((s) => s.halatFeed);
  const h = useOverlay((s) => s.halat);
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
        if (fx.kind !== 'halat' || !fx.team || !h) return null;
        const t = h.teams[fx.team];
        const text = fx.event === 'join' ? `${t.name} takımına katıldı` : `${fx.giftName ?? 'Hediye'}${fx.count && fx.count > 1 ? ` x${fx.count}` : ''} → ${t.name}`;
        return (
          <div key={item.id} className="anim-pop">
            <Glass className="flex items-center gap-3 px-3 py-2" style={{ borderColor: `${t.color}88` }}>
              <Avatar name={fx.displayName ?? '?'} url={fx.avatarUrl} size={44} ring={t.color} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[24px] font-extrabold leading-tight text-white">{fx.displayName}</div>
                <div className="truncate font-display text-[20px] font-bold leading-tight" style={{ color: mix(t.color, '#ffffff', 0.4) }}>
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

/** Spiker (halay ile ayni anons akisi) */
export function HalatAnnouncer({ width = 820 }: { width?: number }) {
  const a = useOverlay((s) => s.announce);
  const enabled = useOverlay((s) => s.settings.announcer.enabled);
  if (!a || !enabled) return null;
  return (
    <div key={a.id} className="anim-ticker" style={{ width }}>
      <Glass className="flex items-center gap-3 px-4 py-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff3b5c] text-white">
          <MicIcon size={22} />
        </span>
        <span className="font-display text-[27px] font-bold leading-tight text-white">{a.text}</span>
      </Glass>
    </div>
  );
}
