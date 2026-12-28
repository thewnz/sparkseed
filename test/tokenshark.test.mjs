import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as shark from '../desktop/tokenshark.mjs';
import { apiPresetMeta, resolveApiEndpoint } from '../desktop/api-presets.mjs';
import { checkTokenSharkNetwork, diagnoseAgent, listApiModels, requestAgent, tokenSharkWatch, translatePaperText, verifyTokenShark } from '../desktop/agents.mjs';
import { detectCapability } from '../desktop/figure-capabilities.mjs';
import {
  buildApiRequest,
  buildMobileProviderEntries,
  diagnoseMobileApi,
  listMobileApiModels,
  normalizeApiConfigPatch,
  requestMobileApi,
} from '../mobile-src/mobile/api-client.mjs';
import { createMobileBridge } from '../mobile-src/mobile/bridge.mjs';
import { createMobileStorage } from '../mobile-src/mobile/store-idb.mjs';

const ID = 'ahau-tokenshark';
const BASE = 'https://llmv1.ahau.edu.cn/v1';
const KEY = 'test-key-placeholder';
const config = { base: BASE, model: 'DeepSeek-V4.1-Flash', key: KEY };
const reply = (content, extra = {}) => Response.json({ choices: [{ message: { content, ...extra }, finish_reason: 'stop' }] });
const fail = (status, message, headers = {}) => new Response(JSON.stringify({ error: { message } }), { status, headers });
const question = '{"question":"Check?","options":["A","B"]}';

test('Token鲨预设使用文档地址，模型由用户选择', () => {
  const meta = apiPresetMeta(ID);
  assert.equal(meta.base, BASE);
  assert.equal(meta.model, '');
  assert.equal(meta.protocol, 'openai');
  assert.doesNotMatch(meta.placeholderModel, /deepseek-chat|qwen-plus/);
  const resolved = resolveApiEndpoint(ID, BASE);
  assert.equal(resolved.endpoint, `${BASE}/chat/completions`);
  assert.equal(resolved.modelsEndpoint, `${BASE}/models`);
  assert.deepEqual(resolved.warnings, []);
  assert.match(resolveApiEndpoint(ID, 'https://llm.ahau.edu.cn/').warnings[0], /登录地址/);
  assert.match(resolveApiEndpoint(ID, 'https://llmv1.ahau.edu.cn').warnings[0], /\/v1/);
  assert.deepEqual(resolveApiEndpoint(ID, 'http://10.0.0.8:8000/v1').warnings, []);
  assert.ok(!shark.TOKENSHARK_MODEL_IDS.includes('MiniMax-H3'));
  assert.equal(new Set(shark.TOKENSHARK_MODEL_IDS).size, shark.TOKENSHARK_MODEL_IDS.length);
});

test('Token鲨生成参数默认留空，填写后校验', () => {
  const messages = [{ role: 'user', content: 'hi' }];
  assert.deepEqual(shark.buildTokenSharkBody(config, messages), { model: config.model, messages });
  assert.deepEqual(shark.buildTokenSharkBody({ ...config, options: { maxTokens: '64000', temperature: '0' } }, messages),
    { model: config.model, messages, max_tokens: 64000, temperature: 0 });
  assert.deepEqual(shark.normalizeTokenSharkOptions({ maxTokens: -1, temperature: 9, reasoning_effort: 'high' }), {});
  assert.equal(shark.validateTokenSharkOptions({ maxTokens: '', temperature: '' }), '');
  assert.match(shark.validateTokenSharkOptions({ maxTokens: '1.5' }), /最大输出长度/);
  assert.match(shark.validateTokenSharkOptions({ temperature: '3' }), /温度/);
  assert.equal(shark.normalizeTokenSharkKey(` ${KEY}\n`), KEY);
});

test('Token鲨报错按文档说明分类并保留请求 ID', () => {
  const cases = [
    [401, 'Invalid API Key', 'auth'],
    [403, 'Forbidden', 'forbidden'],
    [404, 'Not Found', 'not_found'],
    [400, 'Model Not Found', 'model'],
    [400, 'Invalid Model Name', 'model'],
    [405, '', 'method'],
    [408, '', 'timeout'],
    [413, '', 'payload'],
    [422, '', 'bad_request'],
    [429, 'Too Many Requests', 'rate'],
    [400, 'Budget Exceeded', 'quota'],
    [429, 'Insufficient Quota', 'quota'],
    [500, '', 'server'],
    [502, '', 'gateway'],
    [503, '', 'gateway'],
    [504, '', 'gateway'],
    [400, 'Unsupported parameter: temperature', 'params'],
    [400, 'Unsupported parameter: reasoning_effort', 'params'],
    [400, 'litellm.UnsupportedParamsError', 'params'],
    [400, 'max_tokens 参数错误', 'max_tokens'],
    [400, "messages.content.type 参数非法，取值范围 ['text']", 'text_only'],
    [400, "The 'reasoning_content' in the thinking mode must be passed back to the API", 'reasoning_passback'],
    [400, 'Context Length Exceeded', 'context'],
    [400, 'Content Policy Violation', 'filter'],
    [400, 'This model does not support tools', 'tools'],
    [400, 'Invalid message role', 'role'],
    [400, 'Streaming is not supported', 'stream'],
    [400, 'No healthy deployments available', 'nodes'],
    [400, 'Invalid URL', 'url'],
    [400, 'litellm.BadRequestError', 'bad_request'],
  ];
  for (const [status, detail, code] of cases) {
    const error = shark.tokenSharkError(status, detail);
    assert.equal(error.tokenShark, code, `${status} ${detail}`);
    assert.equal(shark.classifyTokenSharkError(error.message).code, code, error.message);
  }
  const html = shark.tokenSharkError(503, '<html><script>var temperature=1</script></html>');
  assert.equal(html.tokenShark, 'network');
  const withId = shark.tokenSharkError(401, 'bad', { headers: new Headers({ 'x-request-id': 'req-1234' }) });
  assert.match(withId.message, /请求 ID：req-1234/);
  assert.match(shark.classifyTokenSharkError(withId.message).hint, /req-1234/);
  assert.equal(shark.classifyTokenSharkError('返回了非 JSON 响应').code, 'non_json');
  assert.equal(shark.classifyTokenSharkError('Agent 输出达到长度上限').code, 'length');
  assert.equal(shark.tokenSharkNetworkError(new TypeError('fetch failed')).tokenShark, 'network');
  const ssl = new TypeError('fetch failed', { cause: { code: 'CERT_HAS_EXPIRED' } });
  assert.equal(shark.tokenSharkNetworkError(ssl).tokenShark, 'ssl');
});

test('桌面端 Token鲨请求只带默认参数并处理响应', async t => {
  const calls = [];
  let next = () => reply('<think>推理</think>回答');
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    return next();
  });
  assert.equal(await requestAgent(ID, { ...config, key: `${KEY}\n` }, '你好', undefined, 4096), '回答');
  assert.equal(calls[0].url, `${BASE}/chat/completions`);
  assert.equal(calls[0].headers.Authorization, `Bearer ${KEY}`);
  assert.deepEqual(Object.keys(calls[0].body), ['model', 'messages']);

  await requestAgent(ID, { ...config, options: { maxTokens: 8000, temperature: 0.3 } }, '你好');
  assert.equal(calls[1].body.max_tokens, 8000);
  assert.equal(calls[1].body.temperature, 0.3);

  await requestAgent(ID, config, '看图', undefined, 1024, undefined, undefined, [{ mime: 'image/png', bytes: Buffer.from('x') }]);
  assert.equal(calls[2].body.messages[0].content[1].type, 'image_url');

  next = () => fail(403, 'Forbidden', { 'x-request-id': 'abc-123' });
  await assert.rejects(requestAgent(ID, config, '你好'), err => /拒绝访问/.test(err.message) && /abc-123/.test(err.message) && !err.message.includes(KEY));
  next = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(requestAgent(ID, config, '你好'), /连接模型服务失败.*校园网/);
  next = () => new Response('<html>login</html>');
  await assert.rejects(requestAgent(ID, config, '你好'), /非 JSON/);
  next = () => Response.json({ choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] });
  await assert.rejects(requestAgent(ID, config, '你好'), /内容审核/);
  next = () => reply(null, { reasoning_content: '思考' });
  await assert.rejects(requestAgent(ID, config, '你好'), /思考过程/);
  next = () => Response.json({ choices: [{ message: { content: '半句' }, finish_reason: 'length' }] });
  await assert.rejects(requestAgent(ID, config, '你好'), /长度上限/);
});

test('桌面端 Token鲨模型列表、诊断与翻译', async t => {
  let mode = 'models';
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init?.signal?.aborted) throw init.signal.reason;
    if (mode === 'models') {
      assert.equal(String(url), `${BASE}/models`);
      return Response.json({ data: [{ id: 'MiniMax-H3' }, { id: 'GLM-5.3-Flash' }] });
    }
    if (mode === 'missing') return fail(404, 'Not Found');
    bodies.push(JSON.parse(init.body));
    if (mode === 'diag') {
      if (bodies.length > 1) {
        await new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));
      }
      return reply(question);
    }
    return reply('我们提出一种稀疏注意力方法。');
  });
  assert.deepEqual((await listApiModels(ID, config)).models, ['GLM-5.3-Flash']);
  mode = 'missing';
  await assert.rejects(listApiModels(ID, config), /无法获取模型列表.*模型广场/);
  mode = 'diag';
  assert.equal(await diagnoseAgent(ID, config, new AbortController().signal, () => {}), true);
  mode = 'translate';
  const text = await translatePaperText(ID, config, 'We propose a sparse attention method for long sequences.');
  assert.match(text, /稀疏注意力/);
  assert.ok(bodies.every(body => !('max_tokens' in body) && !('temperature' in body) && !('stream' in body)));
});

test('Token鲨视觉能力按文档示例识别', () => {
  assert.equal(detectCapability(ID, 'DeepSeek-V4.1-Flash').vision, true);
  assert.equal(detectCapability(ID, 'Kimi-K3').vision, true);
  assert.equal(detectCapability(ID, 'QwQ-32B').vision, false);
  assert.equal(detectCapability(ID, 'MiniMax-H3').imageApi, false);
  assert.equal(detectCapability(ID, 'QwQ-32B', { [ID]: { vision: true } }).vision, true);
});

test('移动端 Token鲨配置兼容旧数据并保留生成参数', () => {
  const fresh = buildMobileProviderEntries({}).find(e => e.id === ID);
  assert.equal(fresh.base, BASE);
  assert.equal(fresh.ready, false);
  const legacy = { base: 'http://10.1.2.3:8000/v1', model: 'legacy-model', key: KEY };
  const old = buildMobileProviderEntries({ [ID]: legacy }).find(e => e.id === ID);
  assert.equal(old.base, legacy.base);
  assert.equal(old.model, 'legacy-model');
  assert.equal(old.ready, true);
  assert.deepEqual(old.options, {});
  assert.equal('options' in normalizeApiConfigPatch(ID, { model: 'legacy-model' }, legacy), false);

  const saved = normalizeApiConfigPatch(ID, { base: BASE, model: 'GLM-5.3', key: ` ${KEY} `, options: { maxTokens: 4096 } });
  assert.equal(saved.key, KEY);
  assert.deepEqual(saved.options, { maxTokens: 4096 });
  assert.deepEqual(normalizeApiConfigPatch(ID, { model: 'Kimi-K3' }, saved).options, { maxTokens: 4096 });
  assert.equal('options' in normalizeApiConfigPatch(ID, { options: {} }, saved), false);
  assert.throws(() => normalizeApiConfigPatch(ID, { options: { temperature: 5 } }, saved), /温度/);
  assert.equal('options' in normalizeApiConfigPatch('deepseek', { options: { maxTokens: 10 } }), false);

  const req = buildApiRequest({ id: ID, config, messages: [{ role: 'user', content: 'hi' }], maxTokens: 2048, system: 'sys' });
  assert.deepEqual(Object.keys(req.body), ['model', 'messages']);
  assert.equal(req.body.messages[0].role, 'system');
});

test('移动端 Token鲨请求、报错与思考内容回传', async () => {
  const bodies = [];
  const fetchImpl = async (url, init) => {
    assert.equal(url, `${BASE}/chat/completions`);
    const body = JSON.parse(init.body);
    bodies.push(body);
    const assistant = body.messages.find(m => m.role === 'assistant');
    if (assistant && !assistant.reasoning_content) {
      return fail(400, "The 'reasoning_content' in the thinking mode must be passed back to the API");
    }
    return reply('第一轮回答', { reasoning_content: '思考内容' });
  };
  const first = await requestMobileApi(ID, config, '问题', { fetchImpl, maxTokens: 2048 });
  assert.equal(first, '第一轮回答');
  assert.equal('max_tokens' in bodies[0], false);
  const history = [{ role: 'user', content: '问题' }, { role: 'assistant', content: first }, { role: 'user', content: '继续' }];
  assert.equal(await requestMobileApi(ID, config, '', { fetchImpl, messages: history }), '第一轮回答');
  assert.equal(bodies.at(-1).messages[1].reasoning_content, '思考内容');

  await assert.rejects(requestMobileApi(ID, config, 'x', { fetchImpl: async () => fail(401, 'Invalid API Key') }), /认证失败/);
  await assert.rejects(requestMobileApi(ID, config, 'x', { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), /连接模型服务失败/);
  await assert.rejects(requestMobileApi(ID, config, 'x', { fetchImpl: async () => new Response('<html></html>') }), /非 JSON/);
  await assert.rejects(listMobileApiModels(ID, config, async () => fail(404, '')), /模型广场/);
  const listed = await listMobileApiModels(ID, config, async () => Response.json({ data: [{ id: 'MiniMax-H3' }, { id: 'Kimi-K3' }] }));
  assert.deepEqual(listed.models, ['Kimi-K3']);

  const stages = {};
  assert.equal(await diagnoseMobileApi(ID, config, new AbortController().signal, (s, status, message) => { stages[s] = { status, message }; },
    async () => reply(question)), true);
  assert.equal(stages.auth.status, 'passed');
});

test('移动端桥接把 Token鲨参数带入对话', async () => {
  const bodies = [];
  const bridge = createMobileBridge({
    storage: createMobileStorage({ memoryOnly: true }),
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      return reply('好的');
    },
  });
  await bridge.configureApi(ID, { ...config, options: { temperature: 0.2 } });
  await bridge.setDefaultAgent(ID);
  const session = await bridge.createAgentSession({ mode: 'chat', title: '测试' });
  await bridge.sendAgentMessage({ sessionId: session.id, message: '你好' });
  assert.equal(bodies[0].model, config.model);
  assert.equal(bodies[0].temperature, 0.2);
  assert.equal('max_tokens' in bodies[0], false);
  const entry = (await bridge.getSettings()).entries.find(e => e.id === ID);
  assert.deepEqual(entry.options, { temperature: 0.2 });
});

test('移动端使用独立的 Token鲨模块副本', () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.equal(read('mobile-src/mobile/tokenshark.mjs'), read('desktop/tokenshark.mjs'));
  assert.equal(read('mobile-src/mobile/api-presets.mjs'), read('desktop/api-presets.mjs'));
  for (const path of ['mobile-src/ui/provider-settings.jsx', 'mobile-src/mobile/api-client.mjs']) {
    assert.doesNotMatch(read(path), /desktop\/(?:api-presets|tokenshark)\.mjs/);
  }
});

test('粘贴的密钥会被自动清理', () => {
  const fake = 'sk-placeholder0000';
  for (const raw of [` ${fake}\n`, `"${fake}"`, `Bearer ${fake}`, `API Key：${fake}`, `密钥 ${fake}。`, `${fake}\u200b`]) {
    assert.deepEqual(shark.inspectTokenSharkKey(raw), { key: fake, problem: '' }, raw);
  }
  assert.equal(shark.cleanPastedTokenSharkKey('Bearer other-key-123'), 'other-key-123');
  assert.match(shark.inspectTokenSharkKey('sk-abc****').problem, /隐藏/);
  assert.match(shark.inspectTokenSharkKey('https://llm.ahau.edu.cn/').problem, /网址/);
  assert.match(shark.inspectTokenSharkKey('abc').problem, /太短/);
});

test('校园网检测不带密钥并区分可达状态', async t => {
  const seen = [];
  const probe = response => shark.probeTokenShark(`${BASE}/models`, async (url, init) => {
    seen.push(init);
    if (response instanceof Error) throw response;
    return response;
  });
  assert.equal((await probe(fail(401, 'missing key'))).state, 'online');
  assert.equal((await probe(Response.json({ data: [] }))).state, 'online');
  assert.equal((await probe(new Response('<html>503</html>', { status: 503 }))).state, 'offline');
  assert.equal((await probe(new Response('<html>login</html>', { status: 200 }))).state, 'offline');
  assert.equal((await probe(new TypeError('fetch failed'))).state, 'offline');
  assert.ok(seen.every(init => !init.headers && init.credentials === 'omit'));

  const slow = await shark.probeTokenShark(BASE, (_url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  }), { timeoutMs: 10 });
  assert.equal(slow.reason, 'timeout');

  const cors = await shark.probeTokenShark(BASE, async (_url, init) => {
    if (init.mode === 'no-cors') return { type: 'opaque' };
    throw new TypeError('Failed to fetch');
  }, { allowOpaque: true });
  assert.equal(cors.state, 'unknown');

  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, `${BASE}/models`);
    return fail(401, 'missing key');
  });
  assert.equal((await checkTokenSharkNetwork()).state, 'online');
});

test('自动接入会挑选模型、换用备选模型并在失败时交给用户选择', async () => {
  const stages = [];
  const ok = await shark.connectTokenShark({
    listModels: async () => ({ models: ['Other-Model', 'GLM-5.3-Flash', 'MiniMax-H3'] }),
    verify: async () => ({ ok: true, latencyMs: 12 }),
    onStage: stage => stages.push(stage),
  });
  assert.equal(ok.status, 'ready');
  assert.equal(ok.model, 'GLM-5.3-Flash');
  assert.deepEqual(ok.models, ['GLM-5.3-Flash', 'Other-Model']);
  assert.deepEqual(stages, ['models', 'verify']);

  const tried = [];
  const second = await shark.connectTokenShark({
    current: 'Other-Model',
    listModels: async () => ['GLM-5.3-Flash', 'Other-Model'],
    verify: async model => {
      tried.push(model);
      return model === 'Other-Model' ? { ok: false, message: shark.tokenSharkError(403, '').message } : { ok: true };
    },
  });
  assert.deepEqual(tried, ['Other-Model', 'GLM-5.3-Flash']);
  assert.equal(second.model, 'GLM-5.3-Flash');

  const never = async () => assert.fail('不应验证');
  assert.equal((await shark.connectTokenShark({ listModels: async () => { throw shark.tokenSharkModelsError(404); }, verify: never })).status, 'choose');
  assert.equal((await shark.connectTokenShark({ listModels: async () => [], verify: never })).status, 'choose');
  const auth = await shark.connectTokenShark({ listModels: async () => { throw shark.tokenSharkModelsError(401); }, verify: never });
  assert.equal(auth.code, 'auth');
  const quota = await shark.connectTokenShark({
    listModels: async () => ['GLM-5.3', 'Kimi-K3'],
    verify: async () => ({ ok: false, message: shark.tokenSharkError(400, 'Budget Exceeded').message }),
  });
  assert.equal(quota.status, 'failed');
  assert.equal(quota.code, 'quota');
  const manual = await shark.connectTokenShark({ model: 'Kimi-K3', listModels: never, verify: async () => ({ ok: true }) });
  assert.equal(manual.model, 'Kimi-K3');
});

test('验证连接与离校提示', async t => {
  let offline = false;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (offline) throw new TypeError('fetch failed');
    assert.equal(JSON.parse(init.body).messages[0].content, shark.TOKENSHARK_VERIFY_PROMPT);
    return reply('好');
  });
  assert.equal((await verifyTokenShark(config)).ok, true);
  let events = 0;
  const off = tokenSharkWatch.subscribe(() => { events += 1; });
  offline = true;
  assert.equal((await verifyTokenShark(config)).ok, false);
  assert.equal(events, 0);
  await assert.rejects(requestAgent(ID, config, '你好'), /校园 Wi-Fi/);
  assert.equal(events, 1);
  off();

  const calls = [];
  const bridge = createMobileBridge({
    storage: createMobileStorage({ memoryOnly: true }),
    fetchImpl: async (url, init) => {
      calls.push({ url, headers: init.headers || {} });
      if (offline) throw new TypeError('Failed to fetch');
      return init.method === 'GET' ? fail(401, 'missing key') : reply('好');
    },
  });
  offline = false;
  assert.equal((await bridge.checkTokenSharkNetwork()).state, 'online');
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal((await bridge.verifyTokenShark(config)).ok, true);
  await bridge.configureApi(ID, config);
  await bridge.verifyTokenShark({ base: 'https://example.com/v1', model: 'x' });
  assert.equal(calls.at(-1).headers.Authorization, undefined);
  await bridge.setDefaultAgent(ID);
  let mobileEvents = 0;
  const stop = bridge.onTokenSharkOffline(() => { mobileEvents += 1; });
  offline = true;
  const session = await bridge.createAgentSession({ mode: 'chat', title: '测试' });
  await bridge.sendAgentMessage({ sessionId: session.id, message: '你好' }).catch(() => {});
  assert.equal(mobileEvents, 1);
  stop();
});
