import { useEffect, useState, type ReactNode } from 'react';
import { bootstrap, login, useAdmin } from './store';
import { Button, TextInput } from './ui';
import { Dashboard } from './pages/Dashboard';
import { ScenePage } from './pages/Scene';
import { GiftsPage } from './pages/Gifts';
import { RulesPage } from './pages/Rules';
import { ParticipantsPage } from './pages/Participants';
import { TestPage } from './pages/TestSim';
import { AudioPage } from './pages/AudioPage';
import { AnalyticsPage } from './pages/Analytics';
import { SettingsPage } from './pages/SettingsPage';
import { HalatPage } from './pages/HalatPage';
import { CuvalPage } from './pages/CuvalPage';

type Tab = 'live' | 'halat' | 'cuval' | 'scene' | 'gifts' | 'rules' | 'people' | 'test' | 'audio' | 'analytics' | 'settings';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'live', label: 'Canlı yayın', icon: '📡' },
  { id: 'halat', label: 'Halat & bilek', icon: '🪢' },
  { id: 'cuval', label: 'Çuval yarışı', icon: '🏁' },
  { id: 'scene', label: 'Sahne', icon: '🎬' },
  { id: 'gifts', label: 'Hediyeler', icon: '🎁' },
  { id: 'rules', label: 'Komut & kurallar', icon: '⚙️' },
  { id: 'people', label: 'Katılımcılar', icon: '💃' },
  { id: 'test', label: 'Test & simülasyon', icon: '🧪' },
  { id: 'audio', label: 'Ses & spiker', icon: '🎙️' },
  { id: 'analytics', label: 'Analitik', icon: '📊' },
  { id: 'settings', label: 'Ayarlar', icon: '🛠️' },
];

function Login() {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = async () => {
    setErr('');
    try {
      await login(pw);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl border border-ink-700 bg-ink-900 p-8 shadow-2xl">
        <div className="font-display text-3xl font-extrabold text-white">
          HALAY <span className="text-accent">ARENA</span>
        </div>
        <p className="mt-1 text-sm text-ink-400">Yönetim paneli girişi</p>
        <div className="mt-6">
          <TextInput label="Yönetici şifresi" type="password" value={pw} onChange={setPw} onEnter={submit} />
          {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
          <Button tone="primary" className="mt-4 w-full" onClick={submit}>
            Giriş yap
          </Button>
          <p className="mt-4 text-xs leading-relaxed text-ink-500">
            Şifre ilk çalıştırmada sunucu konsoluna yazılır ve <code className="text-ink-300">data/admin-password.txt</code> dosyasında saklanır.
            Kalıcı şifre için <code className="text-ink-300">.env</code> içinde <code className="text-ink-300">ADMIN_PASSWORD</code> tanımlayın.
          </p>
        </div>
      </div>
    </div>
  );
}

function Toasts() {
  const toasts = useAdmin((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`anim-pop rounded-xl px-4 py-2.5 text-sm font-medium shadow-xl ${
            t.tone === 'ok' ? 'bg-emerald-600 text-white' : t.tone === 'err' ? 'bg-red-600 text-white' : 'bg-ink-700 text-ink-100'
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

function StatusPill() {
  const st = useAdmin((s) => s.status);
  const sock = useAdmin((s) => s.socketOk);
  const c = st?.connection.state;
  const color = !sock ? 'bg-red-500' : c === 'connected' ? 'bg-emerald-500' : c === 'connecting' || c === 'reconnecting' ? 'bg-amber-400' : 'bg-ink-500';
  return (
    <div className="flex items-center gap-2 text-xs text-ink-300">
      <span className={`h-2.5 w-2.5 rounded-full ${color} ${c === 'connected' ? 'animate-pulse' : ''}`} />
      {!sock ? 'Sunucu bağlantısı yok' : c === 'connected' ? `@${st?.connection.username}` : st?.simulation ? 'Simülasyon' : 'TikTok bağlı değil'}
    </div>
  );
}

export default function AdminApp() {
  const token = useAdmin((s) => s.token);
  const ready = useAdmin((s) => s.ready);
  const logout = useAdmin((s) => s.logout);
  const [tab, setTab] = useState<Tab>(() => {
    try {
      return (localStorage.getItem('halayarena.tab') as Tab) || 'live';
    } catch {
      return 'live';
    }
  });
  const [err, setErr] = useState('');

  useEffect(() => {
    document.title = 'HalayArena · Yönetim';
    if (token && !ready) bootstrap().catch((e) => setErr((e as Error).message));
  }, [token, ready]);

  useEffect(() => {
    try {
      localStorage.setItem('halayarena.tab', tab);
    } catch {
      /* yoksay */
    }
  }, [tab]);

  if (!token) return <Login />;
  if (!ready)
    return (
      <div className="flex min-h-full items-center justify-center text-ink-400">
        {err ? <span className="text-red-400">{err}</span> : 'Yükleniyor…'}
      </div>
    );

  const pages: Record<Tab, ReactNode> = {
    live: <Dashboard />,
    halat: <HalatPage />,
    cuval: <CuvalPage />,
    scene: <ScenePage />,
    gifts: <GiftsPage />,
    rules: <RulesPage />,
    people: <ParticipantsPage />,
    test: <TestPage />,
    audio: <AudioPage />,
    analytics: <AnalyticsPage />,
    settings: <SettingsPage />,
  };

  return (
    <div className="flex min-h-full">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-ink-800 bg-ink-900/60 p-4">
        <div className="mb-6 px-2 font-display text-2xl font-extrabold text-white">
          HALAY <span className="text-accent">ARENA</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                tab === t.id ? 'bg-accent/15 font-semibold text-white ring-1 ring-accent/40' : 'text-ink-300 hover:bg-ink-800'
              }`}
            >
              <span className="w-5 text-center">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-4 space-y-3 border-t border-ink-800 pt-4">
          <StatusPill />
          <a href="/overlay" target="_blank" rel="noreferrer" className="block text-xs text-sky-300 hover:underline">
            Yayın ekranını aç ↗
          </a>
          <button onClick={logout} className="text-xs text-ink-400 hover:text-white">
            Çıkış yap
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6 lg:p-8">{pages[tab]}</main>
      <Toasts />
    </div>
  );
}
