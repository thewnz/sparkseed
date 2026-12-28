/**
 * Integration point for a paid Cloud Sync plan.
 *
 * Without a provider the built-in relay is open to signed-in accounts. A commercial build
 * registers one with registerCloudSyncProvider() before the settings screen opens:
 *
 *   provider.getEntitlement() -> { active: boolean, plan?: string, expiresAt?: string }
 *   provider.checkout()       -> starts the purchase flow
 *   provider.sync()           -> optional replacement for the built-in sync
 */
export const CLOUD_SYNC_FEATURE = 'cloud-sync';
export const CLOUD_SYNC_INQUIRY_URL = 'https://github.com/thewnz/sparkseed';

let provider = null;

export function registerCloudSyncProvider(next) {
  provider = next && typeof next.getEntitlement === 'function' ? next : null;
}

export async function getCloudSyncState() {
  if (!provider) return { status: 'active', plan: '', expiresAt: '', builtIn: true };
  try {
    const entitlement = await provider.getEntitlement(CLOUD_SYNC_FEATURE);
    if (entitlement?.active === true) {
      return { status: 'active', plan: entitlement.plan || '', expiresAt: entitlement.expiresAt || '' };
    }
    return { status: 'locked', canCheckout: typeof provider.checkout === 'function' };
  } catch (err) {
    return { status: 'error', error: err?.message || '无法读取云同步授权状态' };
  }
}

export async function startCloudSyncCheckout() {
  if (typeof provider?.checkout !== 'function') throw new Error('云端同步尚未开放购买。');
  return provider.checkout(CLOUD_SYNC_FEATURE);
}

export async function runCloudSync(options = {}) {
  const state = await getCloudSyncState();
  if (state.status !== 'active') throw new Error('需要开通云端同步后才能使用。');
  if (typeof provider?.sync === 'function') return provider.sync(options);
  return globalThis.recorder?.cloudSyncCall?.('sync');
}
