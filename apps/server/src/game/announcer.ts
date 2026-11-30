import { speakableName, type AnnounceCategory, type AnnouncerSettings, type FxEvent } from '@halay/shared';

/**
 * Cevrimdisi calisan hazir anons sistemi.
 * - Kategoriye gore farkli cumleler, yakin zamanda kullanilanlari tekrar etmez
 * - Anons sirasi, oncelik ve minimum bekleme suresi
 * - Uygunsuz isimler oyun motorunda zaten "Misafir" olarak degistirilir;
 *   speakNames kapaliysa isim hic seslendirilmez.
 * Ileride TTS / yapay zeka servisleri `AnnouncementProvider` olarak eklenebilir.
 */

export interface AnnounceVars {
  name?: string;
  gift?: string;
  count?: number;
  figure?: string;
  /** Takim adi (halat cekme) */
  team?: string;
}

/** Bir kategorinin cumlelerini degistirmek icin (orn. halat cekme modu kendi cumlelerini kullanir) */
export type AnnounceTemplates = Partial<Record<AnnounceCategory, string[]>>;

const T: Record<AnnounceCategory, string[]> = {
  join: [
    '{name} halaya katıldı!',
    'Hoş geldin {name}, halay seni bekliyordu!',
    '{name} de aramıza katıldı, meydan şenleniyor!',
    'Bir kişi daha halayda: {name}!',
    '{name} el ele tutuştu, halay büyüyor!',
    'Halay uzuyor! {name} de geldi!',
    'Meydana bakın, {name} halayda!',
  ],
  leader: [
    'Halayın başına yeni bir isim geçti: {name}!',
    'Yeni halay başımız {name}, alkışlar!',
    'Mendil el değiştirdi! Halay başı artık {name}!',
    'Halay başı {name}! Salla mendili, coşsun meydan!',
  ],
  gift: [
    '{name} gönderdi: {gift}! Çok teşekkürler!',
    '{gift} için teşekkürler {name}!',
    '{name} meydanı coşturdu, {gift} geldi!',
    'Bir alkış da {name} için! {gift} geldi!',
    '{name} sayesinde halay şenlendi: {figure}!',
  ],
  musician: [
    'Davulcu başladı, meydan şenlendi!',
    'Davul {name} için gümbürdüyor!',
    'Zurna {name} için ötüyor!',
    'Davul zurna {name} şerefine!',
    'Tokmaklar havada! Bu ritim {name} için!',
  ],
  show: [
    'Sahne şovu başlıyor! {name} sayesinde!',
    'Işıklar yanıyor, konfetiler uçuşuyor! Teşekkürler {name}!',
    'Meydan yıkılıyor! Büyük şov {name} adına!',
    'Beğeniler doldu, tempo yükseliyor!',
  ],
  follow: ['{name} takip etti, teşekkürler!', 'Aileye yeni katılım: {name}!', '{name} artık bizden, hoş geldin!'],
  share: ['{name} yayını paylaştı, sağ ol!', 'Paylaşan {name} için kocaman alkış!', '{name} halayı herkese duyurdu!'],
  hype: [
    'Maraşlılar halaya hazır mı?',
    'Antepliler nerede? Halay başlıyor!',
    'Diyarbakır, Van, Erzurum... Herkes halaya!',
    'Birazdan yeni halay turumuz başlayacak!',
    'Halayda şu an {count} kişi var. Sen de HALAY yaz, aramıza katıl!',
    'Davulun sesini duyan meydana gelsin!',
    'Omuz omuza, el ele... Halay devam ediyor!',
    'Kayserililer, Sivaslılar, Malatyalılar... Meydan sizi bekliyor!',
    'HALAY yaz, ismin meydanda dans etsin!',
    'Karakterin kadın mı olsun erkek mi? KADIN ya da ERKEK yaz!',
  ],
  welcome: ['Hoş geldin {name}!', 'Yayına hoş geldin {name}!'],
  taki: [
    '{name} {gift} taktı! Maşallah!',
    'Takı töreni! {name} gelinle damada {gift} taktı!',
    '{name} {gift} taktı, alkışlar {name} için!',
    'Altınlar parlıyor! {name} {gift} taktı!',
    '{name} eli açık çıktı: {gift}! Sağ olsun!',
    'Gelinimiz ışıl ışıl! {name} {gift} taktı!',
  ],
};

/** Ankara havasi modunun cumleleri (verilmeyen kategoriler halay cumlelerini kullanir) */
export const ANKARA_TEMPLATES: AnnounceTemplates = {
  join: [
    '{name} oyuna katıldı, alkışlar!',
    'Meydana bakın, {name} geldi!',
    '{name} de aramızda, Ankara havası coşuyor!',
    'Hoş geldin {name}, kaşıklar seni bekliyor!',
    '{name} halkaya katıldı, eller havaya!',
  ],
  leader: [
    'Meydanın yıldızı artık {name}!',
    '{name} ortaya çıktı, kaşıklar şakırdasın!',
    'Sahne {name} için! Oyna bakalım!',
  ],
  gift: [
    '{name} gönderdi: {gift}! Çok teşekkürler!',
    '{gift} için teşekkürler {name}!',
    '{name} meydanı coşturdu, {gift} geldi!',
    'Bir alkış da {name} için! {gift} geldi!',
  ],
  hype: [
    'Ankara havası başladı! OYNA yaz, aramıza katıl!',
    'Kaşıklar hazır mı? Alkışlar ritme!',
    'Şu an meydanda {count} kişi var. Sen de OYNA yaz!',
    'Eller havaya, omuzlar titresin!',
    'Ankaralılar nerede? Meydan sizi bekliyor!',
    'Karakterini seç: KADIN ya da ERKEK yaz!',
  ],
  welcome: ['Hoş geldin {name}!', 'Yayına hoş geldin {name}, OYNA yaz!'],
};

/**
 * Kabe tavafi modunun cumleleri: sakin ve saygili; halay/gosteri cumleleri kullanilmaz.
 * Verilmeyen kategoriler bos liste ile susturulur (halay basi, sahne sovu vb. bu modda anlamsiz).
 */
export const TAVAF_TEMPLATES: AnnounceTemplates = {
  join: [
    '{name} tavafa başladı. Allah kabul etsin.',
    "{name} Kâbe'yi tavaf ediyor.",
    'Hoş geldin {name}, tavafın kabul olsun.',
    '{name} de tavafta, dualarımız seninle.',
  ],
  gift: ['{name}, {gift} için Allah razı olsun.', 'Teşekkürler {name}, dualarımızdasın.', '{name} için dua ediyoruz, Allah razı olsun.'],
  follow: ['{name} takip etti, Allah razı olsun.'],
  share: ['{name} yayını paylaştı, Allah razı olsun.'],
  hype: [
    "TAVAF yaz, ismin Kâbe'yi tavaf etsin.",
    'Şu an {count} kişi tavafta. Sen de TAVAF yaz.',
    'Tavaf yedi şavttır, her şavt Hacerü’l-Esved hizasından başlar.',
    'Kalbinden geçen duayı yorumlara yaz, birlikte âmin diyelim.',
    'Rabbim bütün dualarımızı kabul etsin.',
  ],
  welcome: ['Hoş geldin {name}.', 'Yayına hoş geldin {name}, TAVAF yaz.'],
  leader: [],
  musician: [],
  show: [],
  taki: [],
};

/** Seytan taslama modunun cumleleri: sakin ve saygili */
export const RAMY_TEMPLATES: AnnounceTemplates = {
  join: ['{name} cemrelere doğru yola çıktı.', '{name} taşlamaya başladı, Allah kabul etsin.', 'Hoş geldin {name}, Rabbim ibadetini kabul etsin.'],
  gift: ['{name}, {gift} için Allah razı olsun.', 'Teşekkürler {name}, dualarımızdasın.', '{name} için dua ediyoruz, Allah razı olsun.'],
  follow: ['{name} takip etti, Allah razı olsun.'],
  share: ['{name} yayını paylaştı, Allah razı olsun.'],
  hype: [
    'TAŞLA yaz, sen de cemrelerde taşını at.',
    'Her taşta Bismillah, Allahu Ekber.',
    'Şu an {count} kişi cemrelerde. Sen de TAŞLA yaz.',
    'Rabbim bizi her türlü kötülükten muhafaza etsin.',
    'Sırasıyla Küçük, Orta ve Akabe cemresine yedişer taş atılır.',
  ],
  welcome: ['Hoş geldin {name}.', 'Yayına hoş geldin {name}, TAŞLA yaz.'],
  leader: [],
  musician: [],
  show: [],
  taki: [],
};

/** Ozel (yeni bir ad gerektirmeyen) cumleler: isimsiz kullanilabilenler */
function fill(tpl: string, v: AnnounceVars, nameValue: string): string {
  return tpl
    .replaceAll('{name}', nameValue)
    .replaceAll('{gift}', v.gift ?? 'hediye')
    .replaceAll('{count}', String(v.count ?? 0))
    .replaceAll('{figure}', v.figure ?? 'özel figür')
    .replaceAll('{team}', v.team ?? '');
}

interface QueuedAnnouncement {
  category: AnnounceCategory;
  text: string;
  speak: string;
  priority: number;
  at: number;
}

export class Announcer {
  private queue: QueuedAnnouncement[] = [];
  private recent = new Map<string, number[]>();
  private lastSpokeAt = 0;
  private lastAnyAt = 0;
  private seq = 0;

  constructor(
    private readonly settings: () => AnnouncerSettings,
    private readonly emit: (fx: FxEvent) => void,
    private readonly random: () => number = Math.random,
    /** Sabit liste ya da o anki moda gore liste donduren fonksiyon */
    private readonly templates: AnnounceTemplates | (() => AnnounceTemplates) = {},
  ) {}

  /**
   * @param list Bu anons icin kullanilacak cumleler (verilmezse kategorinin cumleleri).
   * Ayni cumle yakin zamanda tekrar edilmez (liste basina takip edilir).
   */
  private pick(category: AnnounceCategory, v: AnnounceVars, list?: string[]): string {
    const tpl = typeof this.templates === 'function' ? this.templates() : this.templates;
    const all = list ?? tpl[category] ?? T[category];
    const key = list ? `${category}:${list[0]}` : tpl[category] ? `${category}:${tpl[category]![0]}` : category;
    let pool = all.map((t, i) => ({ t, i }));
    // Gerekli degiskeni olmayan sablonlari ele
    if (!v.name) pool = pool.filter((p) => !p.t.includes('{name}'));
    if (!v.gift) pool = pool.filter((p) => !p.t.includes('{gift}'));
    if (!v.figure) pool = pool.filter((p) => !p.t.includes('{figure}'));
    if (!v.team) pool = pool.filter((p) => !p.t.includes('{team}'));
    if (v.count === undefined) pool = pool.filter((p) => !p.t.includes('{count}'));
    if (pool.length === 0) pool = all.map((t, i) => ({ t, i })).filter((p) => !/\{\w+\}/.test(p.t));
    if (pool.length === 0) return '';
    const recent = this.recent.get(key) ?? [];
    const fresh = pool.filter((p) => !recent.includes(p.i));
    const choices = fresh.length ? fresh : pool;
    const c = choices[Math.floor(this.random() * choices.length)];
    recent.push(c.i);
    while (recent.length > Math.max(1, Math.floor(all.length / 2))) recent.shift();
    this.recent.set(key, recent);
    return c.t;
  }

  say(category: AnnounceCategory, vars: AnnounceVars, priority: number, now: number, list?: string[]): boolean {
    const s = this.settings();
    if (!s.enabled || !s.categories[category]) return false;
    const tpl = this.pick(category, vars, list);
    if (!tpl) return false;
    const display = fill(tpl, vars, vars.name ?? '');
    const spokenName = vars.name ? (s.speakNames ? speakableName(vars.name) || 'yeni misafirimiz' : 'yeni misafirimiz') : '';
    const speak = fill(tpl, { ...vars, gift: vars.gift }, spokenName);
    this.queue.push({ category, text: display, speak, priority, at: now });
    this.queue.sort((a, b) => b.priority - a.priority || a.at - b.at);
    // Kuyruk sinirini asanlari (dusuk oncelikli) at
    while (this.queue.length > s.maxQueue) this.queue.pop();
    return true;
  }

  /** Yonetici tarafindan yazilan manuel anons (aninda, siranin basina) */
  manual(text: string, now: number): void {
    this.queue.unshift({ category: 'hype', text, speak: text, priority: 1000, at: now });
  }

  tick(now: number, ctx: { participants: number }): void {
    const s = this.settings();
    if (!s.enabled) {
      this.queue = [];
      return;
    }
    // Eskimis anonslari at (30 sn'den eski)
    this.queue = this.queue.filter((a) => now - a.at < 30_000 || a.priority >= 1000);
    if (now - this.lastSpokeAt >= s.minGapSec * 1000 && this.queue.length) {
      const a = this.queue.shift()!;
      this.lastSpokeAt = now;
      this.lastAnyAt = now;
      this.emit({ kind: 'announce', id: `an-${++this.seq}`, text: a.text, speak: a.speak, category: a.category, at: now });
      return;
    }
    if (s.categories.hype && now - this.lastAnyAt >= s.hypeIntervalSec * 1000) {
      this.lastAnyAt = now;
      this.say('hype', { count: ctx.participants }, 0, now);
    }
  }

  reset(): void {
    this.queue = [];
  }

  /** Siradaki (henuz okunmamis) bir kategorinin anonslarini atar (eskimis olmasinlar) */
  drop(category: AnnounceCategory): void {
    this.queue = this.queue.filter((a) => a.category !== category);
  }
}
