/**
 * TikTok-Live-Connector mesajlarini HalayArena'nin normalize olay bicimine cevirir.
 * Saf fonksiyonlardir (yan etkisiz) ve test edilir.
 *
 * Desteklenen bicimler:
 *  - v2.x (protobuf): user.id / user.displayId / user.avatarThumb.urlList,
 *    chat.content, like.count / like.total, gift.gift.{name,diamondCount,type,image}
 *  - v1.x (eski): user.userId / user.uniqueId / profilePictureUrl, chat.comment,
 *    like.likeCount / totalLikeCount, gift.giftDetails.{giftName,diamondCount,giftType}
 */
export type AnyObj = Record<string, any>;

export function firstUrl(img: AnyObj | undefined): string | undefined {
  if (!img) return undefined;
  const list = img.urlList ?? img.url_list ?? img.url;
  if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
  if (typeof list === 'string') return list;
  return undefined;
}

export interface NormUser {
  userId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string;
}

export function mapUser(u: AnyObj | undefined): NormUser | null {
  if (!u) return null;
  const uniqueId = String(u.uniqueId ?? u.displayId ?? '').trim();
  let userId = String(u.userId ?? u.id ?? '').trim();
  if (!userId || userId === '0') {
    if (!uniqueId) return null;
    userId = `u:${uniqueId}`;
  }
  const nickname = String(u.nickname ?? uniqueId ?? '').trim();
  const avatarUrl =
    u.profilePictureUrl ??
    (Array.isArray(u.profilePicture?.urls) ? u.profilePicture.urls[0] : undefined) ??
    firstUrl(u.profilePicture) ??
    firstUrl(u.avatarThumb) ??
    firstUrl(u.avatarMedium);
  const out: NormUser = { userId: userId.slice(0, 64), uniqueId: uniqueId.slice(0, 64), nickname: nickname.slice(0, 200) };
  if (typeof avatarUrl === 'string' && /^https:\/\//.test(avatarUrl)) out.avatarUrl = avatarUrl.slice(0, 2048);
  return out;
}

export function eventId(type: string, data: AnyObj, user: NormUser, extra = ''): string {
  const msgId = data?.common?.msgId ?? data?.msgId;
  if (msgId && String(msgId) !== '0') return `${type}:${msgId}`;
  const t = data?.common?.createTime ?? data?.createTime ?? Date.now();
  return `${type}:${user.userId}:${t}:${extra}`;
}

export function eventTs(data: AnyObj): number {
  const t = Number(data?.common?.createTime ?? data?.createTime);
  return Number.isFinite(t) && t > 1e12 ? t : Date.now();
}

export function normalizeChat(data: AnyObj): AnyObj | null {
  const user = mapUser(data?.user);
  if (!user) return null;
  const text = String(data.comment ?? data.content ?? '');
  return { source: 'tiktok', type: 'chat', id: eventId('chat', data, user), ts: eventTs(data), user, text: text.slice(0, 1000) };
}

export function normalizeGift(data: AnyObj): AnyObj | null {
  const user = mapUser(data?.user);
  if (!user) return null;
  const gift = data.gift ?? {};
  const details = data.giftDetails ?? {};
  const ext = data.extendedGiftInfo ?? {};
  const giftId = String(data.giftId ?? gift.id ?? details.id ?? '');
  if (!giftId || giftId === '0') return null;
  const giftType = Number(gift.type ?? details.giftType ?? ext.type ?? 0);
  const repeatCount = Math.max(1, Math.floor(Number(data.repeatCount || data.comboCount || 1)) || 1);
  const out: AnyObj = {
    source: 'tiktok',
    type: 'gift',
    id: eventId('gift', data, user, `${giftId}:${repeatCount}:${data.repeatEnd ? 1 : 0}`),
    ts: eventTs(data),
    user,
    giftId: giftId.slice(0, 64),
    giftName: String(gift.name || details.giftName || ext.name || `Hediye ${giftId}`).slice(0, 100),
    diamondCount: Math.max(0, Math.floor(Number(gift.diamondCount ?? details.diamondCount ?? ext.diamond_count ?? 0)) || 0),
    repeatCount,
    repeatEnd: Boolean(data.repeatEnd),
    streakable: giftType === 1,
    groupId: String(data.groupId ?? ''),
  };
  const img = firstUrl(gift.image) ?? firstUrl(gift.icon) ?? firstUrl(details.giftImage) ?? firstUrl(ext.image);
  if (img && /^https:\/\//.test(img)) out.imageUrl = img.slice(0, 2048);
  return out;
}

export function normalizeLike(data: AnyObj): AnyObj | null {
  const user = mapUser(data?.user);
  if (!user) return null;
  const likeCount = Math.max(0, Math.floor(Number(data.likeCount ?? data.count ?? 0)) || 0);
  const total = Math.floor(Number(data.totalLikeCount ?? data.total));
  return {
    source: 'tiktok',
    type: 'like',
    id: eventId('like', data, user, String(likeCount)),
    ts: eventTs(data),
    user,
    likeCount,
    ...(Number.isFinite(total) && total >= 0 ? { totalLikes: total } : {}),
  };
}

export function normalizeSimple(type: 'follow' | 'share' | 'member', data: AnyObj): AnyObj | null {
  const user = mapUser(data?.user);
  if (!user) return null;
  return { source: 'tiktok', type, id: eventId(type, data, user), ts: eventTs(data), user };
}

export function mapGiftList(raw: AnyObj): AnyObj[] {
  const list: AnyObj[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.gifts)
      ? raw.gifts
      : Array.isArray(raw?.data?.gifts)
        ? raw.data.gifts
        : Array.isArray(raw?.giftList)
          ? raw.giftList
          : [];
  return list
    .map((g) => ({
      giftId: String(g.id ?? g.giftId ?? ''),
      name: String(g.name ?? g.giftName ?? ''),
      diamondCount: Number(g.diamondCount ?? g.diamond_count ?? 0) || 0,
      imageUrl: firstUrl(g.image) ?? firstUrl(g.icon),
      streakable: Number(g.type ?? g.giftType ?? 0) === 1,
    }))
    .filter((g) => g.giftId && g.name);
}
