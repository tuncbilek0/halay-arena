import { describe, expect, it } from 'vitest';
import { liveEventSchema } from '@halay/shared';
import { mapGiftList, normalizeChat, normalizeGift, normalizeLike, normalizeSimple } from './normalize';

/**
 * Ornekler tiktok-live-connector 2.5 / tiktok-live-proto v3 tip tanimlarindaki
 * alan adlarina gore hazirlandi (WebcastChatMessage, WebcastGiftMessage, WebcastLikeMessage, User).
 * Ayrica eski (v1) bicim de desteklenir.
 */
const protoUser = {
  id: '7012345678901234567',
  displayId: 'ahmet_maras46',
  nickname: 'Ahmet 🌹',
  avatarThumb: { urlList: ['https://p16-sign-va.tiktokcdn.com/abc~100x100.webp'], uri: 'x', height: 100, width: 100 },
};
const common = (msgId: string) => ({ method: 'X', msgId, roomId: '1', createTime: '1794780000123' });

describe('TikTok olay donusturucu', () => {
  it('v2 yorumunu normalize eder ve sunucu semasindan gecer', () => {
    const ev = normalizeChat({ common: common('7400000000000000001'), user: protoUser, content: 'HALAY' });
    expect(ev).toMatchObject({ type: 'chat', text: 'HALAY', user: { userId: protoUser.id, uniqueId: 'ahmet_maras46', nickname: 'Ahmet 🌹' } });
    expect(ev!.user.avatarUrl).toContain('tiktokcdn.com');
    expect(ev!.ts).toBe(1794780000123);
    expect(liveEventSchema.safeParse(ev).success).toBe(true);
  });

  it('v2 streak hediyesini (Rose, giftType 1) dogru alanlarla normalize eder', () => {
    const ev = normalizeGift({
      common: common('7400000000000000002'),
      giftId: '5655',
      repeatCount: 3,
      repeatEnd: 0,
      groupId: '1794780000',
      user: protoUser,
      gift: { id: '5655', name: 'Rose', diamondCount: 1, type: 1, image: { urlList: ['https://p19-webcast.tiktokcdn.com/rose.png'] } },
    });
    expect(ev).toMatchObject({ type: 'gift', giftId: '5655', giftName: 'Rose', diamondCount: 1, repeatCount: 3, repeatEnd: false, streakable: true, groupId: '1794780000' });
    expect(liveEventSchema.safeParse(ev).success).toBe(true);
  });

  it('streak bitis olayini (repeatEnd 1) ayri kimlikle uretir', () => {
    const base = { common: { ...common('0') }, giftId: '5655', repeatCount: 3, groupId: 'g', user: protoUser, gift: { name: 'Rose', diamondCount: 1, type: 1 } };
    const a = normalizeGift({ ...base, repeatEnd: 0 });
    const b = normalizeGift({ ...base, repeatEnd: 1 });
    expect(a!.id).not.toBe(b!.id);
  });

  it('eski (v1) bicimi de destekler', () => {
    const ev = normalizeGift({
      msgId: '99',
      giftId: 5655,
      repeatCount: 1,
      repeatEnd: true,
      user: { userId: '123', uniqueId: 'eski_kullanici', nickname: 'Eski', profilePictureUrl: 'https://p16.tiktokcdn.com/a.jpg' },
      giftDetails: { giftName: 'Rose', diamondCount: 1, giftType: 1 },
    });
    expect(ev).toMatchObject({ giftId: '5655', giftName: 'Rose', streakable: true, user: { userId: '123', uniqueId: 'eski_kullanici' } });
    expect(liveEventSchema.safeParse(ev).success).toBe(true);
    const chat = normalizeChat({ msgId: '5', user: { userId: '123', uniqueId: 'x', nickname: 'X' }, comment: 'katıl' });
    expect(chat!.text).toBe('katıl');
  });

  it('begeni sayisini ve toplami okur (v2: count/total)', () => {
    const ev = normalizeLike({ common: common('7400000000000000003'), count: 15, total: '12345', user: protoUser });
    expect(ev).toMatchObject({ type: 'like', likeCount: 15, totalLikes: 12345 });
    expect(liveEventSchema.safeParse(ev).success).toBe(true);
  });

  it('takip / paylasim / giris olaylarini uretir', () => {
    for (const t of ['follow', 'share', 'member'] as const) {
      const ev = normalizeSimple(t, { common: common(`74000000000000001${t.length}`), user: protoUser });
      expect(ev!.type).toBe(t);
      expect(liveEventSchema.safeParse(ev).success).toBe(true);
    }
  });

  it('kullanici kimligi yoksa kullanici adini kullanir, ikisi de yoksa olayi atar', () => {
    expect(normalizeChat({ user: { displayId: 'sadece_ad', nickname: 'S' }, content: 'x' })!.user.userId).toBe('u:sadece_ad');
    expect(normalizeChat({ user: { nickname: 'kimliksiz' }, content: 'x' })).toBeNull();
    expect(normalizeChat({ content: 'x' })).toBeNull();
    expect(normalizeGift({ user: protoUser })).toBeNull(); // hediye kimligi yok
  });

  it('https olmayan avatarlari kabul etmez', () => {
    const ev = normalizeChat({ user: { id: '1', displayId: 'a', nickname: 'a', avatarThumb: { urlList: ['http://kotu.example/a.png'] } }, content: 'x' });
    expect(ev!.user.avatarUrl).toBeUndefined();
  });

  it('hediye listesini farkli bicimlerden okur', () => {
    const raw = { gifts: [{ id: 5655, name: 'Rose', diamond_count: 1, type: 1, image: { url_list: ['https://x.tiktokcdn.com/r.png'] } }, { id: 0, name: '' }] };
    expect(mapGiftList(raw)).toEqual([{ giftId: '5655', name: 'Rose', diamondCount: 1, imageUrl: 'https://x.tiktokcdn.com/r.png', streakable: true }]);
    expect(mapGiftList({ data: { gifts: [{ giftId: '1', giftName: 'A', diamondCount: 5 }] } })[0].name).toBe('A');
    expect(mapGiftList(null as never)).toEqual([]);
  });
});
