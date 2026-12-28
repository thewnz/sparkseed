import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiPresets, apiProtocol, apiPresetDefaults, apiPresetMeta, isApiProvider, isCampusOrLanHost } from '../desktop/api-presets.mjs';
import { diagnoseAgent, generateQuestion, listApiModels, providers } from '../desktop/agents.mjs';
import { rankTextModels } from '../desktop/model-catalog.mjs';
import { detectCapability } from '../desktop/figure-capabilities.mjs';

test('预设覆盖主流大模型且接口均为 https、协议合法', () => {
  const ids = apiPresets.map(p => p.id);
  assert.equal(new Set(ids).size, ids.length, 'id 不重复');
  for (const preset of apiPresets) {
    assert.ok(['openai', 'anthropic'].includes(preset.protocol), preset.id + ' 协议合法');
    if (preset.id !== 'custom' && !preset.campus) assert.match(preset.base, /^https:\/\//, preset.id + ' 官方接口 https');
    if (preset.id !== 'custom' && !preset.campus) assert.ok(preset.model, preset.id + ' 有默认模型');
  }
  for (const id of ['ahau-tokenshark', 'openai', 'anthropic', 'gemini', 'deepseek', 'qwen', 'zhipu', 'custom', 'custom-anthropic']) {
    assert.ok(ids.includes(id), '包含 ' + id);
  }
  assert.ok(ids.length <= 10, '预设列表精简只保留主流与自定义服务');
  const campus = apiPresetMeta('ahau-tokenshark');
  assert.equal(campus?.campus, true);
  assert.equal(campus?.base, 'https://llmv1.ahau.edu.cn/v1');
  assert.equal(campus?.model, '');
  assert.equal(isCampusOrLanHost('10.10.2.8'), true);
  assert.equal(isCampusOrLanHost('tokenshark.ahau.edu.cn'), true);
  assert.equal(isCampusOrLanHost('api.openai.com'), false);
});

test('协议映射与自定义默认值', () => {
  assert.equal(isApiProvider('deepseek'), true);
  assert.equal(isApiProvider('kimi'), false, 'CLI 不算 API provider');
  assert.equal(apiProtocol('anthropic'), 'anthropic');
  assert.equal(apiProtocol('deepseek'), 'openai');
  assert.equal(apiProtocol('custom'), 'openai');
  assert.ok(apiPresetDefaults('deepseek').base.length > 0);
  assert.equal(apiPresetDefaults('custom').base, '');
  assert.equal(apiPresetDefaults('custom').model, '');
});

test('providers 表包含全部 API 预设与本机 CLI（含 Antigravity CLI）', () => {
  for (const preset of apiPresets) assert.ok(providers[preset.id], 'providers 含 ' + preset.id);
  assert.ok(providers.claude && providers.codex && providers.kimi && providers.agy, '保留本机 CLI 并新增 agy');
  assert.equal(isApiProvider('agy'), false, 'agy 属于本机 CLI');
  assert.equal(isApiProvider('custom:siliconflow'), true, '支持动态自定义服务 ID');
  assert.equal(apiProtocol('custom:my-claude', { protocol: 'anthropic' }), 'anthropic');
});

test('listApiModels 拒绝 CLI、未保存地址的预设提示先保存', async () => {
  await assert.rejects(listApiModels('kimi', { base: 'https://example.com' }), /兼容 API/);
  await assert.rejects(listApiModels('deepseek', {}), /请先保存 API 地址/);
});

test('新增 API 预设的连接测试使用已保存配置并支持取消', async t => {
  const stageUpdates = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.pathname, '/v1/chat/completions');
    assert.equal(JSON.parse(options.body).model, 'fixture');
    if (fetch.mock.callCount() > 0) {
      await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
    }
    return Response.json({ choices: [{ message: { content: '{"question":"Check?","options":["A","B"]}' } }] });
  });
  const signal = new AbortController().signal;
  const connection = { base: 'http://127.0.0.1/v1', model: 'fixture' };
  assert.equal(await diagnoseAgent('deepseek', connection, signal, (...update) => stageUpdates.push(update)), true);
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(stageUpdates[0], ['availability', 'passed', '已配置']);
  assert.deepEqual(stageUpdates.at(-1), ['cancel', 'passed', '已中止发起的请求']);
});

test('自定义协议、旗舰排序与视觉/推理能力识别', () => {
  const ids = apiPresets.map(p => p.id);
  assert.ok(ids.includes('custom-anthropic'), '包含自定义 Anthropic 兼容');
  assert.equal(apiProtocol('custom-anthropic'), 'anthropic');
  assert.equal(rankTextModels('xai', ['grok-2', 'grok-3-mini', 'grok-3']).recommended, 'grok-3');
  assert.equal(rankTextModels('perplexity', ['sonar', 'sonar-pro', 'sonar-reasoning-pro']).recommended, 'sonar-reasoning-pro');
  assert.equal(detectCapability('mistral', 'pixtral-large-latest').vision, true);
  assert.equal(detectCapability('xai', 'grok-3-mini').reasoning, true);
  assert.equal(detectCapability('qianfan', 'ernie-x1-turbo-32k').reasoning, true);
});

test('runApi 兼容文本块数组响应并准确诊断 404/400/model-not-found 错误', async t => {
  let replyMode = 'blocks';
  t.mock.method(globalThis, 'fetch', async () => {
    if (replyMode === 'blocks') {
      return Response.json({ choices: [{ message: { content: [{ type: 'text', text: '{"question":"Check?","options":["A","B"]}' }] } }] });
    }
    if (replyMode === '404') {
      return new Response('Not Found', { status: 404 });
    }
    return new Response(JSON.stringify({ error: { message: 'model does not exist' } }), { status: 400 });
  });
  const signal = new AbortController().signal;
  const conn = { base: 'http://127.0.0.1/v1', model: 'test-model' };
  const q = await generateQuestion('custom', conn, { body: '测试想法', discussion: [] }, signal);
  assert.equal(q.question, 'Check?');
  replyMode = '404';
  await assert.rejects(generateQuestion('custom', conn, { body: '测试想法', discussion: [] }, signal), /404|接口地址不存在/);
  replyMode = '400';
  await assert.rejects(generateQuestion('custom', conn, { body: '测试想法', discussion: [] }, signal), /模型不可用/);
});
