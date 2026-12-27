export const CLI_PROVIDER_IDS = Object.freeze(['codex', 'claude', 'kimi', 'agy']);
const CLI_ID_SET = new Set(CLI_PROVIDER_IDS);

export function isCliProviderId(id) {
  return CLI_ID_SET.has(String(id || '').trim());
}

/**
 * Detects whether Sparkseed is running in the mobile/tablet build or runtime
 * (dedicated mobile.html entry, Capacitor native WebView, or ?platform=mobile).
 */
export function isMobileRuntime() {
  if (typeof globalThis === 'undefined') return false;
  if (globalThis.__SPARKSEED_MOBILE__ === true) return true;
  if (globalThis.recorder?.platform === 'mobile') return true;
  if (globalThis.document?.documentElement?.dataset?.platform === 'mobile') return true;
  if (typeof globalThis.location?.search === 'string' && /(?:^|[?&])platform=mobile(?:&|$)/.test(globalThis.location.search)) {
    return true;
  }
  return false;
}

export function isNativeMobileContainer() {
  if (typeof globalThis === 'undefined') return false;
  const cap = globalThis.Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    try { return Boolean(cap.isNativePlatform()); } catch { return false; }
  }
  return false;
}

export function isTouchViewport() {
  if (typeof globalThis === 'undefined' || typeof globalThis.matchMedia !== 'function') return false;
  return globalThis.matchMedia('(pointer: coarse), (max-width: 1023px)').matches;
}

export function filterMobileAgentEntries(entries) {
  return (Array.isArray(entries) ? entries : []).filter(entry => entry && entry.api !== false && !isCliProviderId(entry.id));
}

export function getFormFactor(width) {
  const w = Number.isFinite(width)
    ? width
    : (typeof globalThis !== 'undefined' && Number.isFinite(globalThis.innerWidth) ? globalThis.innerWidth : 1280);
  if (w <= 719) return 'phone';
  if (w <= 1023) return 'pad-portrait';
  if (w <= 1366 && isTouchViewport()) return 'pad-landscape';
  return 'desktop';
}
