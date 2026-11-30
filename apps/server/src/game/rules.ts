import { matchCommand, type ActionType, type CommandDef, type GiftRule } from '@halay/shared';

export const DEFAULT_ACTION_DURATION: Record<ActionType, number> = {
  none: 0,
  join: 0,
  special_dance: 6,
  figure: 8,
  tempo_boost: 15,
  drum_solo: 12,
  zurna_solo: 12,
  become_leader: 8,
  stage_show: 15,
  couple_dance: 15,
  confetti: 4,
  fireworks: 6,
  hearts: 4,
  taki: 4,
};

export const DEFAULT_ACTION_PRIORITY: Record<ActionType, number> = {
  none: 0,
  join: 0,
  special_dance: 20,
  figure: 40,
  tempo_boost: 30,
  drum_solo: 60,
  zurna_solo: 60,
  become_leader: 80,
  stage_show: 95,
  couple_dance: 70,
  confetti: 10,
  fireworks: 10,
  hearts: 5,
  taki: 30,
};

const SPECIFICITY: Record<GiftRule['matchKind'], number> = { giftId: 3, giftName: 2, diamondRange: 1 };

/**
 * Yorum komutlari ve hediye kurallarini eslestirir.
 * Kurallar her cagrida guncel listeden okunur; panelden yapilan degisiklikler aninda gecerlidir.
 */
export class RuleEngine {
  constructor(
    private readonly getCommands: () => CommandDef[],
    private readonly getGiftRules: () => GiftRule[],
  ) {}

  matchCommand(text: string): CommandDef | null {
    if (!text) return null;
    let best: CommandDef | null = null;
    for (const c of this.getCommands()) {
      if (!c.enabled) continue;
      if (!matchCommand(text, c.keyword, c.match)) continue;
      // Daha uzun anahtar kelime daha ozeldir
      if (!best || c.keyword.length > best.keyword.length) best = c;
    }
    return best;
  }

  matchGift(g: { giftId: string; giftName: string; diamondCount: number }): GiftRule | null {
    let best: GiftRule | null = null;
    let bestScore = -1;
    const name = g.giftName.trim().toLocaleLowerCase('tr-TR');
    for (const r of this.getGiftRules()) {
      if (!r.enabled) continue;
      let ok = false;
      switch (r.matchKind) {
        case 'giftId':
          ok = !!r.giftId && r.giftId === g.giftId;
          break;
        case 'giftName':
          ok = !!r.giftName && r.giftName.trim().toLocaleLowerCase('tr-TR') === name;
          break;
        case 'diamondRange':
          ok =
            r.minDiamonds !== undefined &&
            g.diamondCount >= r.minDiamonds &&
            (r.maxDiamonds === undefined || g.diamondCount <= r.maxDiamonds);
          break;
      }
      if (!ok) continue;
      const score = SPECIFICITY[r.matchKind] * 1000 + r.priority;
      if (score > bestScore) {
        best = r;
        bestScore = score;
      }
    }
    return best;
  }
}

/** Kullanici + kural basina bekleme suresi takibi */
export class CooldownTracker {
  private last = new Map<string, number>();

  ready(key: string, cooldownSec: number, now: number): boolean {
    if (cooldownSec <= 0) return true;
    const t = this.last.get(key);
    return t === undefined || now - t >= cooldownSec * 1000;
  }

  mark(key: string, now: number): void {
    this.last.set(key, now);
    if (this.last.size > 20_000) {
      const cutoff = now - 3600_000;
      for (const [k, t] of this.last) if (t < cutoff) this.last.delete(k);
    }
  }

  clear(): void {
    this.last.clear();
  }
}
