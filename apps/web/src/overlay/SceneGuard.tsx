import { Component, useEffect, useState, type ReactNode } from 'react';

/**
 * Yayin ekrani 3D sahnesi icin koruma:
 * - Cizim sirasinda beklenmedik bir hata olursa sahne 3 sn sonra yeniden kurulur
 *   (arayuz katmani - isimler, bildirimler - calismaya devam eder).
 * - Ekran karti baglami (WebGL context) kaybolur ve geri gelmezse sahne yeniden kurulur.
 */
class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('[sahne] hata, yeniden kuruluyor:', error);
    this.props.onError();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function SceneGuard({ children }: { children: ReactNode }) {
  const [gen, setGen] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => {
      setPending(false);
      setGen((g) => g + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [pending]);

  useEffect(() => {
    let restoreTimer: ReturnType<typeof setTimeout> | null = null;
    const onLost = (e: Event) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      e.preventDefault(); // tarayicinin baglami geri yuklemesine izin ver
      console.warn('[sahne] WebGL baglami kayboldu');
      restoreTimer = setTimeout(() => setPending(true), 5000);
    };
    const onRestored = () => {
      if (restoreTimer) clearTimeout(restoreTimer);
      restoreTimer = null;
      console.warn('[sahne] WebGL baglami geri geldi, sahne yenileniyor');
      setPending(true);
    };
    window.addEventListener('webglcontextlost', onLost, true);
    window.addEventListener('webglcontextrestored', onRestored, true);
    return () => {
      window.removeEventListener('webglcontextlost', onLost, true);
      window.removeEventListener('webglcontextrestored', onRestored, true);
      if (restoreTimer) clearTimeout(restoreTimer);
    };
  }, []);

  if (pending) return null;
  return (
    <Boundary key={gen} onError={() => setPending(true)}>
      {children}
    </Boundary>
  );
}
