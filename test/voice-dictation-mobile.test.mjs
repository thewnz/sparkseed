import test from 'node:test';
import assert from 'node:assert/strict';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';

test('mobile bridge dictate delegates to native Capacitor VoiceDictation plugin and supports stopDictation', async () => {
  let calledLang = '';
  let stopped = false;
  const prevCap = globalThis.Capacitor;
  globalThis.Capacitor = {
    Plugins: {
      VoiceDictation: {
        startDictation: async ({ lang }) => {
          calledLang = lang;
          return { text: '  这是一段测试语音记录  ' };
        },
        stopDictation: async () => {
          stopped = true;
        },
      },
    },
  };
  try {
    const kv = new Map();
    const store = {
      get: async (k, fb) => (kv.has(k) ? kv.get(k) : fb),
      set: async (k, v) => { kv.set(k, v); },
    };
    const bridge = createMobileBridge({ store });
    const text = await bridge.dictate('req-1');
    assert.equal(calledLang, 'zh-CN');
    assert.equal(text, '这是一段测试语音记录');
    assert.equal(stopped, false);
  } finally {
    if (prevCap === undefined) delete globalThis.Capacitor;
    else globalThis.Capacitor = prevCap;
  }
});
