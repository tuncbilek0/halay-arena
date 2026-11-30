import { Vector3 } from 'three';

/*
 * Kabe tavafi sahnesinin olculeri (metre). Kabe biraz kucultulmus olcekte (~0.75): insanlar gorunur kalsin.
 * Yerel cerceve: kapinin bulundugu yuz +X, Hicr-i Ismail'in bulundugu yuz -Z tarafinda.
 * Kuslarin bakisiyla saat yonunun tersine tavaf sirasi: Hacerul-Esved kosesi (+X,+Z) -> kapi yuzu (+X)
 * -> Irak kosesi (+X,-Z) -> Hicr-i Ismail (-Z) -> Sam kosesi (-X,-Z) -> Yemen kosesi (-X,+Z) -> tekrar Hacerul-Esved.
 */
export const KAABA_W = 8.5; // X
export const KAABA_D = 9; // Z
export const KAABA_H = 10;
/** Hicr-i Ismail (Hatim) yarim daire duvari: -Z yuzunun ortasindan */
export const HATIM_R = 4.4;
export const HATIM_H = 1.3;
/** Makam-i Ibrahim */
export const MAQAM = new Vector3(7.4, 0, 1.4);
/** Mermer metafin yaricapi ve revaklarin baslangici */
export const MATAF_R = 36;
export const ARCADE_R = 44;

/**
 * Halka ustundeki aci: konum = (r cos a, 0, -r sin a). Aci arttikca kusbakisi saat yonunun tersine gidilir
 * (Kabe yuruyenin solunda kalir).
 */
export function ringPoint(r: number, a: number, out = new Vector3()): Vector3 {
  return out.set(r * Math.cos(a), 0, -r * Math.sin(a));
}

/** Hacerul-Esved kosesinin acisi: tavaf ve her sart buradan baslar */
export const BLACK_STONE_ANGLE = Math.atan2(-KAABA_D / 2, KAABA_W / 2);

/** Katilimci (isimli) yurume halkalari: Kabe'ye yakin */
export const PARTICIPANT_LANES = [10.2, 11.4, 12.6, 13.8, 15.0];
/** Isimsiz kalabalik halkalari: katilimci halkalarinin arasinda ve disinda (kimse birbirinin icinden gecmez) */
export const CROWD_LANES = [10.8, 12.0, 13.2, 14.4, 15.6, 16.4, 17.2, 18.0, 18.8, 19.6];
/** Metafa giris/cikis yaricapi (kalabaligin disi) */
export const SPAWN_R = 26;

/** Acilari [-PI, PI) araligina getirir */
export function wrapAngle(a: number): number {
  return ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
}

/**
 * Yeni katilimci icin halka secimi: ayni halkadakiler ayni acisal hizla yurudugu icin aradaki mesafe sabit kalir.
 * Baslangic acisinda en genis bosluk olan halka secilir (iceri halkalar, bosluk yeterliyse tercih edilir).
 */
export function chooseLane(angle: number, others: { lane: number; angle: number }[], minGap = 2.2): number {
  let best = 0;
  let bestGap = -1;
  PARTICIPANT_LANES.forEach((r, lane) => {
    let gap = Infinity;
    for (const o of others) if (o.lane === lane) gap = Math.min(gap, Math.abs(wrapAngle(o.angle - angle)) * r);
    if (gap >= minGap && bestGap < minGap) {
      best = lane;
      bestGap = gap;
      return;
    }
    if (bestGap < minGap && gap > bestGap) {
      best = lane;
      bestGap = gap;
    }
  });
  return best;
}
