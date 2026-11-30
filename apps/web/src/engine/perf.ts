import { useThree } from '@react-three/fiber';
import { useRef } from 'react';
import type { QualityLevel } from '@halay/shared';
import { reportPerf } from '../overlay/store';

/**
 * Kare hizi olcumu ve sunucuya performans raporu (yonetim paneli + kalite ayari icin).
 * Donen fonksiyon her karede ham dt ile cagrilir.
 */
export function usePerfReporter(onFps: (fps: number) => void, report: boolean, quality: QualityLevel, count: () => number) {
  const { gl, size } = useThree();
  const perf = useRef({ frames: 0, acc: 0, lastReport: 0 });
  return (rawDt: number) => {
    const p = perf.current;
    p.frames++;
    p.acc += rawDt;
    if (p.acc < 1) return;
    const fps = p.frames / p.acc;
    onFps(fps);
    if (report && performance.now() - p.lastReport > 2000) {
      p.lastReport = performance.now();
      reportPerf({
        fps: Math.round(fps),
        quality,
        characters: count(),
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        width: size.width,
        height: size.height,
      });
    }
    (window as unknown as { __halayFps: number }).__halayFps = fps;
    p.frames = 0;
    p.acc = 0;
  };
}
