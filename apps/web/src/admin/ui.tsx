import { useEffect, useState, type ReactNode } from 'react';

/* Yonetim paneli ortak arayuz bilesenleri (koyu tema) */

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-ink-700 bg-ink-900/80 p-5 shadow-lg shadow-black/20 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[15px] font-semibold tracking-wide text-white">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnTone = 'primary' | 'ghost' | 'danger' | 'success' | 'warn';

export function Button({
  children,
  onClick,
  tone = 'ghost',
  disabled,
  small,
  type = 'button',
  title,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void | Promise<unknown>;
  tone?: BtnTone;
  disabled?: boolean;
  small?: boolean;
  type?: 'button' | 'submit';
  title?: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const tones: Record<BtnTone, string> = {
    primary: 'bg-accent text-white hover:brightness-110',
    ghost: 'border border-ink-600 bg-ink-800 text-ink-200 hover:bg-ink-700',
    danger: 'bg-red-600/90 text-white hover:bg-red-600',
    success: 'bg-emerald-600 text-white hover:bg-emerald-500',
    warn: 'bg-amber-500 text-black hover:bg-amber-400',
  };
  return (
    <button
      type={type}
      title={title}
      disabled={disabled || busy}
      onClick={async () => {
        if (!onClick) return;
        setBusy(true);
        try {
          await onClick();
        } finally {
          setBusy(false);
        }
      }}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
        small ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
      } ${tones[tone]} ${className}`}
    >
      {busy && <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1.5">
      <span>
        <span className="block text-sm text-ink-200">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-ink-400">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-accent' : 'bg-ink-600'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

/** Surukleme bitince kaydeden kaydirici */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onCommit,
  format = (v) => String(v),
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onCommit: (v: number) => void;
  format?: (v: number) => string;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div className="py-1.5">
      <div className="mb-1 flex justify-between text-sm">
        <span className="text-ink-200">{label}</span>
        <span className="font-mono text-ink-300">{format(v)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => v !== value && onCommit(v)}
        onKeyUp={() => v !== value && onCommit(v)}
        className="w-full accent-[#ff3b5c]"
      />
    </div>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label?: ReactNode; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="block py-1.5">
      {label && <span className="mb-1 block text-sm text-ink-200">{label}</span>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="w-full rounded-xl border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-white outline-none focus:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  onEnter,
  className = '',
}: {
  label?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  onEnter?: () => void;
  className?: string;
}) {
  return (
    <label className={`block py-1.5 ${className}`}>
      {label && <span className="mb-1 block text-sm text-ink-200">{label}</span>}
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
        className="w-full rounded-xl border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-white placeholder:text-ink-500 outline-none focus:border-accent"
      />
    </label>
  );
}

export function NumberInput({ label, value, onCommit, min, max, step = 1 }: { label?: ReactNode; value: number; onCommit: (v: number) => void; min?: number; max?: number; step?: number }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(value)), [value]);
  const commit = () => {
    const n = Number(v);
    if (Number.isFinite(n) && n !== value) onCommit(n);
    else setV(String(value));
  };
  return (
    <label className="block py-1.5">
      {label && <span className="mb-1 block text-sm text-ink-200">{label}</span>}
      <input
        type="number"
        value={v}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setV(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className="w-full rounded-xl border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-white outline-none focus:border-accent"
      />
    </label>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'green' | 'red' | 'amber' | 'gray' | 'blue' | 'pink' }) {
  const t = {
    green: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
    red: 'bg-red-500/15 text-red-300 ring-red-500/30',
    amber: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
    gray: 'bg-ink-700 text-ink-300 ring-ink-600',
    blue: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
    pink: 'bg-pink-500/15 text-pink-300 ring-pink-500/30',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${t}`}>{children}</span>;
}

export function Stat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="rounded-2xl border border-ink-700 bg-ink-900/80 p-4">
      <div className="text-xs uppercase tracking-wider text-ink-400">{label}</div>
      <div className="mt-1 font-display text-3xl font-bold" style={{ color: accent ?? '#fff' }}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-ink-400">{sub}</div>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-ink-700 p-6 text-center text-sm text-ink-400">{children}</div>;
}

export function timeAgo(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s} sn`;
  if (s < 3600) return `${Math.floor(s / 60)} dk`;
  return `${Math.floor(s / 3600)} sa`;
}

export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
