/* Cuval yarisi pisti: yaris +X yonunde, baslangic cizgisi x = 0, bitis x = trackM; kulvarlar Z ekseninde.
   Kulvar genisligi yalnizca gorseldir (dikey ekranda daha dar kulvar, tum yariscilar kadraja sigsin). */

/** Yatay ekranda kulvar genisligi (m) */
export const LANE_W = 1.7;
/** Dikey ekranda kulvar genisligi (m) */
export const LANE_W_PORTRAIT = 1.15;
/** Bitisten sonra yariscilarin durdugu mesafe (m) */
export const RUN_OUT = 2.2;
/** Seyircilerin bulundugu uzak taraf (−Z) ile pist kenari arasi (m) */
export const CROWD_GAP = 2.4;

export function laneZ(lane: number, lanes: number, laneW = LANE_W): number {
  return (lane - (lanes - 1) / 2) * laneW;
}

/** Pistin yarim genisligi (m) */
export function halfWidth(lanes: number, laneW = LANE_W): number {
  return (lanes * laneW) / 2;
}

/** Kursu: bitisin ilerisinde, seyirci tarafinda (piste bakar) */
export function podiumPos(trackM: number, lanes: number, laneW = LANE_W): { x: number; z: number } {
  return { x: trackM + 6.5, z: -(halfWidth(lanes, laneW) + 1.2) };
}

/** Kursu basamaklari: [yukseklik, x ofseti] (1., 2., 3.) */
export const PODIUM_STEPS: [number, number][] = [
  [0.9, 0],
  [0.6, -1.25],
  [0.38, 1.25],
];

/** Lobide yeni yariscinin kulvarina ziplayarak geldigi yer (seyircilerin onunden) */
export function entryPoint(lane: number, lanes: number, laneW = LANE_W): { x: number; z: number } {
  return { x: -3.2 - (lane % 2) * 0.8, z: -(halfWidth(lanes, laneW) + 1.4) };
}
