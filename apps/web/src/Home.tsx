export default function Home() {
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-3xl border border-ink-700 bg-ink-900 p-8 shadow-2xl">
        <div className="font-display text-4xl font-extrabold tracking-wide text-white">
          HALAY <span className="text-accent">ARENA</span>
        </div>
        <p className="mt-2 text-ink-300">TikTok LIVE için 3D etkileşimli halay platformu</p>
        <div className="mt-8 grid gap-3">
          <a
            href="/admin"
            className="rounded-xl bg-accent px-5 py-4 text-center font-semibold text-white transition hover:brightness-110"
          >
            Yönetim paneli
          </a>
          <a
            href="/overlay"
            target="_blank"
            rel="noreferrer"
            className="rounded-xl border border-ink-600 px-5 py-4 text-center font-semibold text-ink-200 transition hover:bg-ink-800"
          >
            Yayın ekranını aç (OBS / TikTok LIVE Studio)
          </a>
        </div>
      </div>
    </div>
  );
}
