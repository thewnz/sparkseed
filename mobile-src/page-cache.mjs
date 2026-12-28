import { createElement, lazy, useEffect, useState } from 'react';

const store = new Map();
const inflight = new Map();

export function readPageCache(key, fallback = undefined) {
  return store.has(key) ? store.get(key) : fallback;
}

export function hasPageCache(key) {
  return store.has(key);
}

export function writePageCache(key, value) {
  if (value === undefined) store.delete(key);
  else store.set(key, value);
  return value;
}

export function clearPageCache(prefix = '') {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}

/** Fetch once into the cache. Later reads by the page itself still refresh it. */
export function warmPageCache(key, fetcher) {
  if (store.has(key)) return Promise.resolve(store.get(key));
  if (inflight.has(key)) return inflight.get(key);
  const task = Promise.resolve().then(fetcher).then(value => {
    if (value !== undefined && value !== null && !store.has(key)) store.set(key, value);
    return store.get(key);
  }, () => undefined).finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}

/** useState seeded from the last committed value for this key. */
export function useCachedState(key, initial) {
  const [seed] = useState(() => ({
    value: readPageCache(key, typeof initial === 'function' ? initial() : initial),
    cached: hasPageCache(key),
  }));
  const [value, setValue] = useState(seed.value);
  useEffect(() => {
    if (!seed.cached && value === seed.value) return;
    if (value !== null && value !== undefined) writePageCache(key, value);
  }, [key, value, seed]);
  return [value, setValue];
}

/** Like React.lazy, but renders synchronously once the module has been preloaded. */
export function preloadable(loader) {
  let Resolved;
  let pending;
  let failed = false;
  const start = () => {
    if (!pending) {
      failed = false;
      pending = new Promise(resolve => resolve(loader())).then(mod => {
        Resolved = mod.default;
        return mod;
      }, error => {
        failed = true;
        throw error;
      });
      pending.catch(() => {});
    }
    return pending;
  };
  const makeLazy = () => lazy(() => start().catch(error => {
    pending = undefined;
    Lazy = makeLazy();
    throw error;
  }));
  let Lazy = makeLazy();
  function Preloaded(props) {
    // Keep one implementation per instance so a late resolve never remounts the view.
    const [View] = useState(() => Resolved || Lazy);
    return createElement(View, props);
  }
  Preloaded.preload = () => {
    if (failed) pending = undefined;
    return start();
  };
  Preloaded.isReady = () => Boolean(Resolved);
  return Preloaded;
}

export function within(promise, ms) {
  let timer;
  const limit = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  return Promise.race([Promise.resolve(promise).catch(() => {}), limit]).finally(() => clearTimeout(timer));
}

/** Starts a request before the view mounts. The result can be taken once. */
export function earlyRequest(fetcher) {
  const entry = { done: false, value: undefined };
  entry.promise = new Promise(resolve => resolve(fetcher())).then(value => {
    entry.done = true;
    entry.value = value;
    return value;
  });
  entry.promise.catch(() => {});
  return entry;
}

/**
 * Keeps the current view on screen until the next one is ready.
 * Only the latest request is committed.
 */
export function createNavigator(prepare, commit, { timeout = 2500 } = {}) {
  let ticket = 0;
  return (target, before) => {
    const current = ++ticket;
    const apply = () => {
      if (current !== ticket) return;
      before?.();
      commit(target);
    };
    const ready = prepare(target);
    if (!ready) {
      apply();
      return Promise.resolve();
    }
    return within(ready, timeout).then(apply);
  };
}
