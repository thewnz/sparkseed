import { useEffect, useRef, useState } from 'react';

export function useDictation(enabled = true) {
  const request = useRef(null);
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');

  function stop() {
    const id = request.current;
    if (!id) return;
    request.current = null;
    setListening(false);
    setPartial('');
    void window.recorder.stopDictation(id).catch(() => {});
  }

  useEffect(() => {
    if (!enabled) stop();
  }, [enabled]);

  useEffect(() => {
    const nativeVoice = typeof globalThis !== 'undefined' ? globalThis.Capacitor?.Plugins?.VoiceDictation : null;
    if (!nativeVoice || typeof nativeVoice.addListener !== 'function') return undefined;
    let handle = null;
    let active = true;
    void Promise.resolve(nativeVoice.addListener('dictationPartial', ev => {
      if (active && request.current) setPartial(String(ev?.text || '').trim());
    })).then(h => {
      if (active) handle = h;
      else h?.remove?.();
    }, () => {});
    return () => {
      active = false;
      handle?.remove?.();
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && !globalThis.Capacitor?.Plugins?.VoiceDictation) stop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      const id = request.current;
      request.current = null;
      if (id) void window.recorder.stopDictation(id).catch(() => {});
    };
  }, []);

  async function listen() {
    if (!enabled || request.current) return '';
    const id = crypto.randomUUID();
    request.current = id;
    setListening(true);
    setPartial('');
    try {
      const text = await window.recorder.dictate(id);
      return request.current === id ? String(text || '').trim() : '';
    } catch (error) {
      if (request.current === id) throw error;
      return '';
    } finally {
      if (request.current === id) {
        request.current = null;
        setListening(false);
        setPartial('');
      }
    }
  }

  return { listen, listening, partial, stop };
}
