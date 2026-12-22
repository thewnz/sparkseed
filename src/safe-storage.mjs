export function safeGet(key, fallback = null) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

export function safeSet(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch { /* ignore quota or restricted storage */ }
}

export function safeRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch { /* ignore restricted storage */ }
}

export function safeSessionGet(key, fallback = null) {
  try {
    const value = sessionStorage.getItem(key);
    return value === null ? fallback : value;
  } catch {
    return fallback;
  }
}

export function safeSessionSet(key, value) {
  try {
    sessionStorage.setItem(key, String(value));
  } catch { /* ignore quota or restricted storage */ }
}
