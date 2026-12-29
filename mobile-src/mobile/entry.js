import { installMobileBridge } from './bridge.mjs';
import { isNativeMobileContainer } from '../platform.mjs';
import { notify } from '../ui/toast.jsx';
import './mobile.css';

// Install real IndexedDB + API-Key-only bridge BEFORE React modules capture window.recorder.
installMobileBridge();

// Android WebView ignores <a download href="blob:..."> clicks; bridge them to native FileExport -> Download/Sparkseed/.
(function installAndroidBlobExportInterceptor() {
  const exporter = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.FileExport : null;
  if (!exporter || typeof exporter.saveFile !== 'function' || typeof HTMLAnchorElement === 'undefined') return;
  const nativeClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patchedAnchorClick(...args) {
    const href = String(this.href || '');
    if (this.hasAttribute('download') && (href.startsWith('blob:') || href.startsWith('data:'))) {
      const filename = String(this.getAttribute('download') || '').trim() || 'sparkseed-export.txt';
      void (async () => {
        try {
          const resp = await fetch(href);
          const blob = await resp.blob();
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error || new Error('读取导出文件失败'));
            reader.readAsDataURL(blob);
          });
          const comma = dataUrl.indexOf(',');
          const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
          const saved = await exporter.saveFile({
            filename,
            base64,
            mimeType: blob.type || 'application/octet-stream',
          });
          notify.success(`已保存到 ${saved?.path || `Download/Sparkseed/${filename}`}`);
        } catch (err) {
          notify.error(err?.message || '导出文件失败，请重试');
        }
      })();
      return;
    }
    return nativeClick.apply(this, args);
  };
})();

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
