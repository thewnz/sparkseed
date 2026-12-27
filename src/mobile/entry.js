import { installMobileBridge } from './bridge.mjs';
import { isNativeMobileContainer } from '../platform.mjs';
import './mobile.css';

// Install real IndexedDB + API-Key-only bridge BEFORE React modules capture window.recorder.
installMobileBridge();

function syncFormFactorAttr() {
  const width = window.innerWidth || 1024;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const factor = width <= 719
    ? 'phone'
    : width <= 1023
      ? 'pad-portrait'
      : (width <= 1366 && coarse)
        ? 'pad-landscape'
        : 'desktop';
  document.documentElement.dataset.formFactor = factor;
}

syncFormFactorAttr();
window.addEventListener('resize', syncFormFactorAttr, { passive: true });
window.addEventListener('orientationchange', syncFormFactorAttr, { passive: true });

// Register PWA service worker for offline shell caching in web browsers only
// (native Capacitor WebView already bundles assets locally and updates via APK/IPA).
if (
  !isNativeMobileContainer()
  && 'serviceWorker' in navigator
  && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  }, { once: true });
}

void import('../main.jsx');
