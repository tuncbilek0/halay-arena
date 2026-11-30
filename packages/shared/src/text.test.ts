import { describe, expect, it } from 'vitest';
import { takiKindFor } from './defaults';
import { ProfanityFilter } from './profanity';
import { foldCommand, matchCommand, sanitizeDisplayName, speakableName } from './text';

describe('metin yardimcilari', () => {
  it('HTML ve kontrol karakterlerini temizler', () => {
    expect(sanitizeDisplayName('<script>alert(1)</script>Ali')).toBe('alert(1)Ali');
    expect(sanitizeDisplayName('A​li\u0000')).toBe('Ali');
    expect(sanitizeDisplayName('"><img src=x>')).toBe('');
    expect(sanitizeDisplayName('Çok uzun bir kullanıcı adı burada', 10)).toHaveLength(10);
  });

  it('Turkce komutlari katlar', () => {
    expect(foldCommand('katıl')).toBe('KATIL');
    expect(foldCommand('Katil!!')).toBe('KATIL');
    expect(foldCommand('İŞÇİ')).toBe('ISCI');
    expect(matchCommand('halay halay', 'HALAY', 'startsWith')).toBe(true);
    expect(matchCommand('hadi halay', 'HALAY', 'contains')).toBe(true);
    expect(matchCommand('halaycı', 'HALAY', 'contains')).toBe(false);
  });

  it('kullanici adini seslendirmeye uygun hale getirir', () => {
    expect(speakableName('ahmet_k_1907')).toBe('ahmet k 1907');
    expect(speakableName('AyseYilmaz')).toBe('Ayse Yilmaz');
    expect(speakableName('meeeeerve🌹')).toBe('meerve');
  });
});

describe('ProfanityFilter', () => {
  const f = new ProfanityFilter(['yasakkelime']);
  it('leetspeak ve ayraclari yakalar', () => {
    expect(f.isProfane('s.i.k.t.i.r')).toBe(true);
    expect(f.isProfane('0r0spu')).toBe(true);
    expect(f.isProfane('amk')).toBe(true);
    expect(f.isProfane('YasakKelime123')).toBe(true);
  });
  it('masum kelimeleri engellemez', () => {
    expect(f.isProfane('Ahmet')).toBe(false);
    expect(f.isProfane('Gökhan')).toBe(false);
    expect(f.isProfane('müsikî')).toBe(false);
    expect(f.isProfane('Kocaeli')).toBe(false);
    expect(f.isProfane('Sıkıntı yok')).toBe(false);
  });
});

describe('takı türü', () => {
  it('otomatik secim hediyenin tek parca degerine gore yapilir', () => {
    expect(takiKindFor(1)).toBe('ceyrek');
    expect(takiKindFor(19)).toBe('ceyrek');
    expect(takiKindFor(20)).toBe('yarim');
    expect(takiKindFor(100)).toBe('tam');
    expect(takiKindFor(500)).toBe('bilezik');
    expect(takiKindFor(undefined)).toBe('ceyrek');
  });
});
