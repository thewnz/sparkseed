// 安农 Token鲨（学校大模型公共服务平台）接入约定。
// 地址、模型示例与报错说明均来自平台使用手册和模型接入说明。

export const TOKENSHARK_ID = 'ahau-tokenshark';
export const TOKENSHARK_BASE = 'https://llmv1.ahau.edu.cn/v1';
export const TOKENSHARK_PORTAL = 'https://llm.ahau.edu.cn/';
export const TOKENSHARK_MODEL_STORE = 'https://llm.ahau.edu.cn/user/model-store';
export const TOKENSHARK_KEYS = 'https://llm.ahau.edu.cn/user/keys';
export const TOKENSHARK_QUOTA = 'https://llm.ahau.edu.cn/user/quota';
export const TOKENSHARK_HINT = 'Token鲨需要在校园网内使用。';
export const TOKENSHARK_OFFLINE_TITLE = '连不上 Token鲨';
export const TOKENSHARK_OFFLINE_HINT = '请连接校园 Wi-Fi；在校外时，先打开并登录学校 VPN 客户端，然后重试。';

export function isTokenShark(id) {
  return id === TOKENSHARK_ID;
}

// 说明文档中出现过的对话模型。平台模型会调整，以「模型广场」和密钥授权范围为准。
export const TOKENSHARK_MODELS = [
  { id: 'DeepSeek-V4.1-Flash', tags: ['工具调用', '图片输入'] },
  { id: 'DeepSeek-V4-Flash', tags: ['工具调用', '图片输入'] },
  { id: 'DeepSeek-V4-Flash-0731', tags: [] },
  { id: 'Deepseek-V4.1-Flash-SS', tags: [] },
  { id: 'DeepSeek-V3', tags: [] },
  { id: 'GLM-5.3-Flash', tags: ['图片输入'] },
  { id: 'GLM-5.3', tags: [] },
  { id: 'Kimi-K3', tags: ['推理', '视觉理解', '函数调用'] },
  { id: 'kimi/kimi-k3', tags: [] },
  { id: 'Kimi-K2.6', tags: ['推理', '视觉理解', '函数调用'] },
  { id: 'Kimi-K2.6-ant', tags: ['推理', '视觉理解', '函数调用'] },
  { id: 'MiniMax-M3', tags: ['推理', '函数调用'] },
  { id: 'MiniMax-M2.7', tags: ['推理', '函数调用'] },
  { id: 'MiniMax-M2.5', tags: ['推理', '函数调用'] },
  { id: 'QwQ-32B', tags: ['推理'] },
  { id: 'DeepSeek-R1-Distill-Qwen-32B', tags: ['推理'] },
  { id: 'DeepSeek-R1-Distill-Qwen-14B', tags: ['推理'] },
  { id: 'DeepSeek-V2-Lite-Chat', tags: ['推理'] },
];

export const TOKENSHARK_MODEL_IDS = TOKENSHARK_MODELS.map(item => item.id);
const modelIndex = new Map(TOKENSHARK_MODELS.map(item => [item.id, item]));

export function tokenSharkModelInfo(id) {
  return modelIndex.get(String(id || '').trim()) || null;
}

export function tokenSharkSupportsVision(id) {
  const tags = tokenSharkModelInfo(id)?.tags || [];
  return tags.includes('图片输入') || tags.includes('视觉理解');
}

export function isTokenSharkMediaModel(id) {
  return /^minimax-h\d/i.test(String(id || '').trim());
}

export function filterTokenSharkModels(ids) {
  return (Array.isArray(ids) ? ids : []).filter(id => !isTokenSharkMediaModel(id));
}

export function tokenSharkEndpointWarnings(parsed) {
  const host = String(parsed?.hostname || '').toLowerCase();
  const path = String(parsed?.pathname || '').replace(/\/+$/, '');
  if (host === 'llm.ahau.edu.cn') {
    return [`这是平台登录地址，模型接口地址应为 ${TOKENSHARK_BASE}`];
  }
  if (host !== 'llmv1.ahau.edu.cn') return [];
  const warnings = [];
  if (parsed.protocol !== 'https:') warnings.push('平台接口地址使用 https://');
  if (!path) warnings.push('接口地址缺少结尾的 /v1');
  else if (!/^\/v1(?:\/(?:chat\/completions|models))?$/.test(path) && !/\/v1\/v1(?:\/|$)/i.test(path)) {
    warnings.push(`平台接口地址应为 ${TOKENSHARK_BASE}`);
  }
  return warnings;
}

export function normalizeTokenSharkKey(value) {
  return String(value || '').replace(/\s+/g, '');
}

export function cleanPastedTokenSharkKey(value) {
  let text = String(value || '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim();
  if (!text) return '';
  const found = text.match(/sk-[A-Za-z0-9_-]+/);
  if (found && (found.index > 0 || /[\s"'“”‘’，。；]/.test(text.slice(found[0].length)))) return found[0];
  text = text
    .replace(/^(?:api[\s_-]*key|authorization|密钥)\s*[:：=]\s*/i, '')
    .replace(/^bearer\s+/i, '')
    .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '');
  return text.replace(/\s+/g, '');
}

// 检查用户粘贴的密钥，返回清理后的值和需要提示的问题。
export function inspectTokenSharkKey(value) {
  const raw = String(value || '').trim();
  if (!raw) return { key: '', problem: '' };
  if (/^https?:\/\//i.test(raw)) return { key: '', problem: '这是一个网址。请粘贴平台「密钥管理」里复制的密钥。' };
  if (/\*{3,}|•{3,}|…/.test(raw)) return { key: '', problem: '这串密钥被隐藏了一部分。请点平台上的复制按钮，再重新粘贴。' };
  const key = cleanPastedTokenSharkKey(raw);
  if (!/^[\x21-\x7e]+$/.test(key)) return { key, problem: '密钥里有无法识别的字符，请从平台重新复制。' };
  if (key.length < 8) return { key, problem: '密钥太短，请确认已经完整复制。' };
  return { key, problem: '' };
}

function optionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizeTokenSharkOptions(value) {
  const input = value && typeof value === 'object' ? value : {};
  const options = {};
  const maxTokens = optionalNumber(input.maxTokens);
  if (maxTokens !== null && maxTokens >= 1) options.maxTokens = Math.min(Math.floor(maxTokens), 1_048_576);
  const temperature = optionalNumber(input.temperature);
  if (temperature !== null && temperature >= 0 && temperature <= 2) options.temperature = Math.round(temperature * 100) / 100;
  return options;
}

export function validateTokenSharkOptions(value) {
  const input = value && typeof value === 'object' ? value : {};
  const rawMax = input.maxTokens;
  if (rawMax !== null && rawMax !== undefined && String(rawMax).trim() !== '') {
    const n = Number(rawMax);
    if (!Number.isInteger(n) || n < 1 || n > 1_048_576) return '最大输出长度请填写 1 到 1048576 之间的整数，或留空使用模型默认值。';
  }
  const rawTemp = input.temperature;
  if (rawTemp !== null && rawTemp !== undefined && String(rawTemp).trim() !== '') {
    const n = Number(rawTemp);
    if (!Number.isFinite(n) || n < 0 || n > 2) return '温度请填写 0 到 2 之间的数值，或留空使用模型默认值。';
  }
  return '';
}

// 默认只发送模型与消息；用户明确填写的参数才附加。
export function buildTokenSharkBody(config, messages) {
  const options = normalizeTokenSharkOptions(config?.options);
  const body = { model: String(config?.model || '').trim(), messages };
  if (options.maxTokens) body.max_tokens = options.maxTokens;
  if (options.temperature !== undefined) body.temperature = options.temperature;
  return body;
}

function cleanRequestId(value) {
  const id = String(value || '').trim();
  return /^[A-Za-z0-9._:-]{4,80}$/.test(id) ? id : '';
}

export function tokenSharkRequestId(headers, detail = '') {
  for (const name of ['x-request-id', 'request-id', 'x-requestid']) {
    const id = cleanRequestId(headers?.get?.(name));
    if (id) return id;
  }
  const text = String(detail || '');
  const match = text.match(/request[\s_-]?id["']?\s*[:=：]\s*["']?([A-Za-z0-9._:-]{4,80})/i);
  return match ? cleanRequestId(match[1]) : '';
}

const ERROR_RULES = [
  { code: 'quota', test: /insufficient[\s_-]*quota|budget[\s_-]*exceeded|exceeded[\s_-]*(?:your\s+)?(?:current\s+)?(?:quota|budget)|quota[\s_-]*(?:exceeded|exhausted)|额度不足|余额不足|超出预算/i,
    summary: '额度不足或超出预算',
    hint: '请在平台「额度管理」查看余额，并确认密钥与额度属于同一空间和项目。' },
  { code: 'auth', test: /invalid[\s_-]*api[\s_-]*key|incorrect api key|unauthorized|authentication|missing (?:credentials|api key)|\b401\b/i,
    summary: 'API Key 认证失败',
    hint: '请在平台「密钥管理」确认密钥已审核通过且未过期，再重新复制完整密钥。' },
  { code: 'rate', test: /rate[\s_-]*limit|too many requests|\b429\b/i,
    summary: '达到额度或请求限制（429）',
    hint: '可能是调用过于频繁或额度不足。请检查剩余额度，降低调用频率后稍等再试。' },
  { code: 'forbidden', test: /forbidden|permission[\s_-]*denied|not allowed to access|\b403\b/i,
    summary: '拒绝访问（403）',
    hint: '请在平台「密钥管理」确认该密钥已授权当前模型。' },
  { code: 'reasoning_passback', test: /reasoning_content/i,
    summary: '模型要求回传上一轮思考内容',
    hint: '请新建对话后重试，或换用其他模型。' },
  { code: 'text_only', test: /messages\.content\.type|image[\s_-]*(?:input|url)[^.]{0,40}not supported|does not support (?:image|vision)/i,
    summary: '当前模型只接受文字输入',
    hint: '需要识别图片时，请换用支持视觉理解的模型。' },
  { code: 'tools', test: /does not support (?:tools|function[\s_-]*calling)|invalid tool calls?|tool call id not found|tool results? missing/i,
    summary: '当前模型不支持这种工具调用',
    hint: '请换用支持函数调用的模型，或改用普通对话。' },
  { code: 'context', test: /context[\s_-]*(?:length|window)|maximum context|too many tokens|input is too long/i,
    summary: '输入内容超出模型上下文长度',
    hint: '请新建对话、减少输入内容，或换用上下文更长的模型。' },
  { code: 'max_tokens', test: /max_(?:completion_)?tokens/i,
    summary: '最大输出长度设置无效',
    hint: '请在「高级设置」中清空最大输出长度，使用模型默认值。' },
  { code: 'params', test: /unsupported[\s_-]*param|unsupportedparamserror|invalid request body|reasoning_effort|temperature|top_p/i,
    summary: '模型不支持当前请求参数',
    hint: '请在「高级设置」中清空自定义设置，使用模型默认值后重试。' },
  { code: 'stream', test: /stream(?:ing)? is not supported/i,
    summary: '当前模型不支持流式输出',
    hint: 'Sparkseed 默认使用非流式请求，请重试或换用其他模型。' },
  { code: 'role', test: /invalid message role/i,
    summary: '消息格式不被当前模型接受',
    hint: '请新建对话后重试，或换用其他模型。' },
  { code: 'filter', test: /content[\s_-]*(?:filter|policy)|content_filter/i,
    summary: '内容审核未通过',
    hint: '请检查提交内容；若正常科研内容被误判，可联系学校数据管理处。' },
  { code: 'model', test: /invalid model|model[\s_-]*not[\s_-]*found|model.{0,60}(?:not found|not supported|unavailable|does not exist|not exist)|no such model/i,
    summary: '模型不可用',
    hint: '请从平台「模型广场」复制模型名称，注意大小写，并确认模型仍在上架。' },
  { code: 'nodes', test: /no healthy deployments/i,
    summary: '暂无可用的模型服务节点',
    hint: '请稍后重试或换用其他模型。' },
  { code: 'url', test: /invalid url/i,
    summary: '接口地址无效',
    hint: `请确认接口地址为 ${TOKENSHARK_BASE}。` },
  { code: 'ssl', test: /certificate|ssl|tls|CERT_/i,
    summary: '证书验证失败',
    hint: '请检查设备系统时间、接口地址和网络代理。' },
];

const STATUS_RULES = {
  400: { code: 'bad_request', summary: '请求参数或模型 ID 无效（400）', hint: '请恢复默认生成参数，核对模型名称后重试。' },
  404: { code: 'not_found', summary: '接口地址不存在或模型已下线（404）', hint: `请确认接口地址为 ${TOKENSHARK_BASE}，并核对模型名称。` },
  405: { code: 'method', summary: '请求方式不支持（405）', hint: '该模型可能不是对话模型，请查看「模型广场」的调用说明。' },
  408: { code: 'timeout', summary: '请求超时（408）', hint: '请检查网络，减少单次提交的内容后重试。' },
  413: { code: 'payload', summary: '请求内容过大（413）', hint: '请压缩图片或分批提交内容。' },
  422: { code: 'bad_request', summary: '请求参数无法处理（422）', hint: '请恢复默认生成参数后重试。' },
  500: { code: 'server', summary: '平台内部错误（500）', hint: '请稍后重试或临时换用其他模型。' },
  502: { code: 'gateway', summary: '连接模型服务失败（502）', hint: '平台与模型供应商通信异常，请稍后重试或换用其他模型。' },
  503: { code: 'gateway', summary: '连接模型服务失败（503）', hint: '服务暂不可用。请确认已连接校园网或学校 VPN，稍后重试。' },
  504: { code: 'gateway', summary: '连接模型服务失败，网关超时（504）', hint: '请减少单次任务量，或换用响应更快的模型。' },
};

const NETWORK_RULE = {
  code: 'network',
  summary: '连接模型服务失败，可能不在校园网内',
  hint: TOKENSHARK_OFFLINE_HINT,
};

const FALLBACK_RULE = {
  code: 'unknown',
  summary: '未完成请求',
  hint: '请依次核对网络、接口地址、密钥和模型名称。',
};

export function describeTokenSharkError(status, detail = '') {
  const code = Number(status) || 0;
  const text = String(detail || '');
  // 网页错误页只按状态码判断，避免页面脚本内容误触发规则。
  const body = /^\s*</.test(text) ? '' : text.slice(0, 4000);
  const probe = `${code || ''} ${body}`;
  if (!body && /^\s*</.test(text) && (code >= 500 || code === 403)) return NETWORK_RULE;
  if (code === 401) return ERROR_RULES.find(rule => rule.code === 'auth');
  for (const rule of ERROR_RULES) {
    if (rule.code === 'ssl' && code) continue;
    if (rule.test.test(probe)) return rule;
  }
  if (STATUS_RULES[code]) return STATUS_RULES[code];
  if (code >= 500) return STATUS_RULES[500];
  if (!code && /fetch|network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|load failed|redirect/i.test(text)) return NETWORK_RULE;
  return FALLBACK_RULE;
}

export function tokenSharkError(status, detail = '', { label = '安农 Token鲨（校园网）', headers } = {}) {
  const rule = describeTokenSharkError(status, detail);
  const requestId = tokenSharkRequestId(headers, detail);
  const error = new Error(`${label}：${rule.summary}。${rule.hint}${requestId ? `（请求 ID：${requestId}）` : ''}`);
  error.tokenShark = rule.code;
  if (requestId) error.requestId = requestId;
  return error;
}

export function tokenSharkNetworkError(error, label) {
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return error;
  const cause = error?.cause;
  const detail = [error?.message, error?.code, cause?.message, cause?.code].filter(Boolean).join(' ');
  const rule = describeTokenSharkError(0, detail);
  return tokenSharkError(0, rule.code === 'ssl' ? detail : 'network', { label });
}

export function classifyTokenSharkError(message = '') {
  const msg = String(message || '');
  if (!msg) return { code: 'unknown', summary: '连接检测未通过', hint: FALLBACK_RULE.hint };
  const rules = [...ERROR_RULES, ...Object.values(STATUS_RULES), NETWORK_RULE, FALLBACK_RULE];
  const known = rules.find(rule => msg.includes(`${rule.summary}。`));
  if (known) {
    const id = msg.match(/请求 ID：([A-Za-z0-9._:-]+)/)?.[1];
    return { code: known.code, summary: known.summary, hint: id ? `${known.hint}请求 ID：${id}` : known.hint };
  }
  if (/非 JSON|Unexpected token '<'/i.test(msg)) {
    return { code: 'non_json', summary: '平台返回了网页内容', hint: `${TOKENSHARK_OFFLINE_HINT}如果校园网需要网页登录，请先重新登录。` };
  }
  if (/长度上限/.test(msg)) {
    return { code: 'length', summary: '输出达到长度上限', hint: '可在「高级设置」中按模型说明调整最大输出长度，或减少输入内容。' };
  }
  if (/超时|TimeoutError/i.test(msg)) {
    return { code: 'timeout', summary: '请求超时', hint: '深度思考模型响应较慢，可稍后重试或换用响应更快的模型。' };
  }
  if (/中止|取消|abort/i.test(msg)) return { code: 'aborted', summary: '已取消请求', hint: '' };
  const status = Number(msg.match(/HTTP\s*(\d{3})/)?.[1] || 0);
  const rule = describeTokenSharkError(status, msg);
  if (rule === FALLBACK_RULE) return { code: 'unknown', summary: msg, hint: FALLBACK_RULE.hint };
  return { code: rule.code, summary: rule.summary, hint: rule.hint };
}

export function tokenSharkModelsError(status, detail = '') {
  const rule = describeTokenSharkError(status, detail);
  if (rule.code === 'auth' || rule.code === 'network') return tokenSharkError(status, detail);
  const reason = rule === FALLBACK_RULE ? `HTTP ${status}` : rule.summary;
  const error = new Error(`无法获取模型列表：${reason}。请从平台「模型广场」复制已授权的模型名称并手动添加。`);
  error.tokenShark = 'models';
  return error;
}

export function isTokenSharkOffline(error) {
  const code = error?.tokenShark || classifyTokenSharkError(error?.message || error || '').code;
  return code === 'network' || code === 'non_json';
}

// 不带密钥探测平台是否可达。
export async function probeTokenShark(url, fetchImpl = globalThis.fetch, { timeoutMs = 6000, allowOpaque = false } = {}) {
  const started = Date.now();
  const attempt = async mode => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const init = { method: 'GET', signal: controller.signal, credentials: 'omit', cache: 'no-store' };
      if (mode) init.mode = mode;
      else init.redirect = 'error';
      const response = await fetchImpl(url, init);
      if (response?.type === 'opaque') return { state: 'unknown' };
      if (response?.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) return { state: 'offline', reason: 'redirect' };
      const type = String(response.headers?.get?.('content-type') || '');
      let body = '';
      if (response.status >= 400 || /html/i.test(type) || !/json/i.test(type)) {
        body = String(await response.text().catch(() => '')).slice(0, 2000);
      } else {
        await response.body?.cancel?.().catch?.(() => {});
      }
      const html = /html/i.test(type) || /^\s*</.test(body);
      if (response.status >= 500) return { state: 'offline', reason: 'gateway', status: response.status };
      if (html && (response.status < 400 || response.status === 403)) return { state: 'offline', reason: 'page', status: response.status };
      return { state: 'online', status: response.status };
    } finally {
      clearTimeout(timer);
    }
  };
  let result;
  try {
    result = await attempt();
  } catch (error) {
    result = { state: 'offline', reason: error?.name === 'AbortError' ? 'timeout' : 'network' };
    if (allowOpaque && error?.name !== 'AbortError') {
      try {
        const opaque = await attempt('no-cors');
        if (opaque.state === 'unknown' || opaque.state === 'online') result = { state: 'unknown', reason: 'cors' };
      } catch { /* 仍然无法连接 */ }
    }
  }
  return { ...result, latencyMs: Math.max(1, Date.now() - started) };
}

export function rankTokenSharkModels(ids, current = '') {
  const list = [...new Set(filterTokenSharkModels(ids).filter(id => typeof id === 'string' && id.trim()))];
  const order = id => {
    if (current && id === current) return -1;
    const index = TOKENSHARK_MODEL_IDS.indexOf(id);
    return index >= 0 ? index : TOKENSHARK_MODEL_IDS.length;
  };
  return list.map((id, index) => ({ id, index })).sort((a, b) => order(a.id) - order(b.id) || a.index - b.index).map(item => item.id);
}

export const TOKENSHARK_VERIFY_PROMPT = '请只回复“好”。';

const RETRYABLE_MODEL_CODES = new Set(['model', 'forbidden', 'not_found', 'method', 'nodes', 'params', 'bad_request', 'server']);

// 自动接入：读取模型、挑选默认模型并验证。不写入配置，由调用方在成功后保存。
export async function connectTokenShark({ listModels, verify, current = '', model = '', onStage = () => {}, isCancelled = () => false }) {
  const messageOf = error => String(error?.message || error || '');
  let candidates = [];
  let listed = [];
  if (model) {
    candidates = [model];
  } else {
    onStage('models');
    try {
      const result = await listModels();
      listed = rankTokenSharkModels(Array.isArray(result) ? result : result?.models, current);
    } catch (error) {
      const info = classifyTokenSharkError(messageOf(error));
      if (['auth', 'network', 'non_json', 'quota', 'ssl'].includes(info.code)) return { status: 'failed', ...info };
      listed = [];
    }
    if (isCancelled()) return { status: 'cancelled' };
    if (!listed.length) {
      if (!current) return { status: 'choose' };
      candidates = [current];
    } else {
      candidates = listed.slice(0, 3);
    }
  }
  let failure = null;
  for (const candidate of candidates) {
    if (isCancelled()) return { status: 'cancelled' };
    onStage('verify', candidate);
    const result = await verify(candidate);
    if (isCancelled()) return { status: 'cancelled' };
    if (result?.ok) return { status: 'ready', model: candidate, models: listed.length ? listed : [candidate], latencyMs: result.latencyMs || 0 };
    failure = classifyTokenSharkError(result?.message || '');
    // 模型已经开始回答，说明密钥和模型都可用。
    if (failure.code === 'length' || /只返回了思考过程/.test(String(result?.message || ''))) {
      return { status: 'ready', model: candidate, models: listed.length ? listed : [candidate], latencyMs: 0 };
    }
    if (failure.code === 'timeout') return { status: 'choose', model: candidate, models: listed, ...failure };
    if (!RETRYABLE_MODEL_CODES.has(failure.code)) return { status: 'failed', model: candidate, models: listed, ...failure };
  }
  return { status: 'choose', model: candidates.at(-1) || '', models: listed, ...(failure || {}) };
}

// 后台请求因网络失败时通知界面。
export function createTokenSharkWatch() {
  const listeners = new Set();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    report(error) {
      if (!isTokenSharkOffline(error)) return;
      for (const listener of listeners) {
        try { listener({ at: Date.now() }); } catch { /* 忽略界面监听错误 */ }
      }
    },
  };
}

export function tokenSharkResponseIssue(data) {
  if (data?.error) {
    const detail = typeof data.error === 'string' ? data.error : (data.error.message || JSON.stringify(data.error));
    return tokenSharkError(Number(data.error.code || data.error.status) || 0, detail);
  }
  const choice = data?.choices?.[0];
  if (choice?.finish_reason === 'content_filter') return tokenSharkError(0, 'content_filter');
  const content = choice?.message?.content;
  const empty = content === null || content === undefined || content === '';
  if (empty && (choice?.message?.reasoning_content || choice?.message?.reasoning)) {
    const error = new Error('模型只返回了思考过程，没有给出回答。请重试，或在「高级设置」中调大最大输出长度。');
    error.tokenShark = 'reasoning_only';
    return error;
  }
  return null;
}

export function stripTokenSharkReasoning(text) {
  const value = String(text ?? '');
  if (!/<\/think(?:ing)?>/i.test(value)) return value;
  return value
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/^[\s\S]*<\/think(?:ing)?>/i, '')
    .trim();
}

// 仅在内存中保留最近的思考内容，供要求回传 reasoning_content 的模型使用。
export function createReasoningCache(limit = 24) {
  const cache = new Map();
  const keyOf = (model, content) => `${model}\u0000${content}`;
  return {
    remember(model, content, reasoning) {
      if (typeof content !== 'string' || !content || typeof reasoning !== 'string' || !reasoning) return;
      const key = keyOf(model, content);
      cache.delete(key);
      cache.set(key, reasoning);
      while (cache.size > limit) cache.delete(cache.keys().next().value);
    },
    attach(model, messages) {
      let attached = 0;
      const next = messages.map(msg => {
        if (msg?.role !== 'assistant' || typeof msg.content !== 'string') return msg;
        const reasoning = cache.get(keyOf(model, msg.content));
        if (!reasoning) return msg;
        attached += 1;
        return { ...msg, reasoning_content: reasoning };
      });
      return attached ? next : null;
    },
  };
}
