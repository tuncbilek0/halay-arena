import type { PublicSettings, Settings } from './types';

type Plain = Record<string, unknown>;

function isPlain(v: unknown): v is Plain {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Derin birlestirme: diziler ve ilkel degerler oldugu gibi degistirilir. */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlain(patch) || !isPlain(base)) return (patch === undefined ? base : (patch as T));
  const out: Plain = { ...(base as Plain) };
  for (const [k, v] of Object.entries(patch)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (v === undefined) continue;
    const cur = out[k];
    out[k] = isPlain(cur) && isPlain(v) ? deepMerge(cur, v) : v;
  }
  return out as T;
}

export function toPublicSettings(s: Settings): PublicSettings {
  return {
    mode: s.mode,
    halat: s.halat,
    ankara: s.ankara,
    tavaf: s.tavaf,
    ramy: s.ramy,
    cuval: s.cuval,
    scene: s.scene,
    audio: s.audio,
    announcer: s.announcer,
    overlay: s.overlay,
    likes: s.likes,
    game: { capacity: s.game.capacity, showAvatars: s.game.showAvatars, tiktokSafe: s.game.tiktokSafe },
  };
}
