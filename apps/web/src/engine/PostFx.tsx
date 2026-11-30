import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * Isima (bloom) son islemesi. Yalnizca 1.0'in ustunde parlakligi olan yuzeyler
 * (ampuller, fenerler, LED ekran, havai fisek, gunes) parlar; isim etiketleri ve
 * kiyafetler etkilenmez. Yuksek/ultra kalitede etkindir.
 */
export function PostFx({ strength }: { strength: number }) {
  const { gl, scene, camera, size } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const composer = useMemo(() => {
    const rt = new WebGLRenderTarget(size.width, size.height, { type: HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, rt);
    c.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new Vector2(size.width, size.height), strength, 0.55, 1.05);
    c.addPass(bloom);
    c.addPass(new OutputPass());
    return { c, bloom, rt };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.c.setPixelRatio(gl.getPixelRatio());
    composer.c.setSize(size.width, size.height);
  }, [composer, gl, size.width, size.height, dpr]);

  useEffect(() => {
    composer.bloom.strength = strength;
  }, [composer, strength]);

  useEffect(
    () => () => {
      composer.c.dispose();
      composer.rt.dispose();
      composer.bloom.dispose();
    },
    [composer],
  );

  // Oncelik 1: R3F'in varsayilan cizimini devralir
  useFrame(() => {
    composer.c.render();
  }, 1);
  return null;
}
