import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
// Yazi tipleri projeye gomulu (cevrimdisi calisir, OBS'de tutarli gorunur)
import '@fontsource/baloo-2/600.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './index.css';

const OverlayApp = lazy(() => import('./overlay/OverlayApp'));
const AdminApp = lazy(() => import('./admin/AdminApp'));
const Home = lazy(() => import('./Home'));
const Preview = lazy(() => import('./Preview'));

const path = window.location.pathname.replace(/\/+$/, '') || '/';
const root = createRoot(document.getElementById('root')!);

function pick() {
  if (path.startsWith('/overlay')) {
    document.body.classList.add('overlay');
    return <OverlayApp />;
  }
  if (path.startsWith('/preview')) {
    document.body.classList.add('overlay');
    return <Preview />;
  }
  if (path.startsWith('/admin')) {
    document.body.classList.add('admin');
    return <AdminApp />;
  }
  document.body.classList.add('admin');
  return <Home />;
}

const app = <Suspense fallback={null}>{pick()}</Suspense>;
// Yayin ekraninda StrictMode cift render'i WebGL kaynaklarini gereksiz yere iki kez olusturur
root.render(path.startsWith('/overlay') ? app : <StrictMode>{app}</StrictMode>);
