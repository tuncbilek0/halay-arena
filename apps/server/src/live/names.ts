/* Simulasyon icin sahte izleyici adlari. Gercek kisilerle ilgisi yoktur. */

export const FIRST_NAMES = [
  'Ahmet', 'Mehmet', 'Ayşe', 'Fatma', 'Mustafa', 'Zeynep', 'Emre', 'Elif', 'Hasan', 'Hüseyin', 'Merve',
  'Burak', 'Esra', 'Murat', 'Gül', 'Serkan', 'Derya', 'Kemal', 'Songül', 'Yusuf', 'Hatice', 'Ömer',
  'Büşra', 'Kadir', 'Sevgi', 'Cem', 'Dilan', 'Rojda', 'Berfin', 'Welat', 'Baran', 'Şilan', 'Ferhat',
  'Nazlı', 'Oğuz', 'Ebru', 'Tuncay', 'Gizem', 'Halil', 'Pınar', 'Rıza', 'Yasemin', 'İbrahim', 'Sinem',
];

const SUFFIXES = ['', '_', '.', '__', '-'];
const CITIES = ['maras', 'antep', 'diyarbakir', 'van', 'sivas', 'kayseri', 'malatya', 'erzurum', 'urfa', 'mus', 'elazig', 'bitlis'];
const EMOJI = ['', '', '', ' 🌹', ' 💃', ' 🎶', ' ✨', ' 🔥'];

export function fakeUser(i: number, rnd: () => number): { userId: string; uniqueId: string; nickname: string } {
  const first = FIRST_NAMES[Math.floor(rnd() * FIRST_NAMES.length)];
  const city = CITIES[Math.floor(rnd() * CITIES.length)];
  const num = rnd() < 0.5 ? String(Math.floor(rnd() * 99)) : rnd() < 0.5 ? String(1900 + Math.floor(rnd() * 120)) : '';
  const sep = SUFFIXES[Math.floor(rnd() * SUFFIXES.length)];
  const ascii = first
    .toLowerCase()
    .replaceAll('ş', 's')
    .replaceAll('ğ', 'g')
    .replaceAll('ü', 'u')
    .replaceAll('ö', 'o')
    .replaceAll('ç', 'c')
    .replaceAll('ı', 'i')
    .replaceAll('i̇', 'i');
  const uniqueId = rnd() < 0.5 ? `${ascii}${sep}${city}${num}` : `${ascii}${sep}${num || Math.floor(rnd() * 999)}`;
  const nickname = rnd() < 0.6 ? `${first}${EMOJI[Math.floor(rnd() * EMOJI.length)]}` : uniqueId;
  return { userId: `sim-${7_000_000_000 + i}`, uniqueId, nickname };
}

export const CHAT_LINES = [
  'Maşallah çok güzel', 'Oyyy oy', 'Davulcu abi süpersin', 'Selamlar Kayseri\'den', 'Gelin çok güzel olmuş',
  'Halay başı kim?', 'Zurnayı açın', 'Bu ne güzel yayın', 'Oley!', 'Eline sağlık', 'Antepten selamlar',
  'Biz de geliyoruz', 'Ses biraz kısık', 'Harika', '👏👏👏', 'Damat çok yakışıklı', 'Delilo delilo',
  'Govend govend', 'Halay olmadan düğün olmaz', 'Mendil sallayın', 'Kurban olayım bu müziğe',
];

export const JOIN_LINES = ['HALAY', 'halay', 'Halay!!', 'katıl', 'KATIL', 'halay 💃', 'davul', 'ZURNA', 'Halay halay'];
