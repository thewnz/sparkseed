import { TOKENSHARK_BASE, TOKENSHARK_HINT, isTokenShark, tokenSharkEndpointWarnings } from './tokenshark.mjs';

// 精简主流大模型官方兼容接口预设 + 校园网接入 + 自定义多服务扩展。
export const apiPresets = [
  {
    id: 'ahau-tokenshark',
    label: '安农 Token鲨（校园网）',
    base: TOKENSHARK_BASE,
    // 模型须与密钥授权范围一致，由用户自行选择。
    model: '',
    protocol: 'openai',
    campus: true,
    placeholderBase: TOKENSHARK_BASE,
    placeholderModel: '粘贴模型名称',
    hint: TOKENSHARK_HINT,
  },
  { id: 'openai', label: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-5', protocol: 'openai' },
  { id: 'anthropic', label: 'Anthropic Claude', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-6', protocol: 'anthropic' },
  { id: 'gemini', label: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', protocol: 'openai' },
  { id: 'deepseek', label: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', protocol: 'openai' },
  { id: 'qwen', label: '通义千问 Qwen', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', protocol: 'openai' },
  { id: 'zhipu', label: '智谱 GLM', base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4.6', protocol: 'openai' },
  { id: 'custom', label: '自定义 OpenAI 兼容', base: '', model: '', protocol: 'openai' },
  { id: 'custom-anthropic', label: '自定义 Anthropic 兼容', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-6', protocol: 'anthropic' },
];

const byId = new Map(apiPresets.map(preset => [preset.id, preset]));

export function isCustomApiId(id) {
  return typeof id === 'string' && /^custom:[a-z0-9][a-z0-9_-]{0,47}$/i.test(id);
}

export function isApiProvider(id) {
  return byId.has(id) || isCustomApiId(id);
}

export function apiProtocol(id, config) {
  if (config?.protocol === 'anthropic' || config?.protocol === 'openai') return config.protocol;
  return byId.get(id)?.protocol || 'openai';
}

export function apiPresetDefaults(id) {
  const preset = byId.get(id);
  return { base: preset?.base || '', model: preset?.model || '' };
}

export function apiPresetMeta(id) {
  return byId.get(id) || null;
}

export function isCampusOrLanHost(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return false;
  if (['localhost', '127.0.0.1', '::1'].includes(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.edu.cn')) return true;
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) return true;
  const parts = host.split('.').map(Number);
  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    return parts[0] === 10
      || (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127)
      || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
      || (parts[0] === 192 && parts[1] === 168);
  }
  return false;
}

/**
 * Pure URL preview & normalization shared by Desktop, Pad, and Phone UI.
 * Trailing `#` preserves the exact path verbatim without auto-appending `/v1` or `/chat/completions`.
 */
export function resolveApiEndpoint(id, rawBase, protocolOverride) {
  const raw = String(rawBase || '').trim();
  const protocol = apiProtocol(id, protocolOverride ? { protocol: protocolOverride } : undefined);
  const anthropic = protocol === 'anthropic';
  const suffix = anthropic ? '/messages' : '/chat/completions';
  const warnings = [];

  if (!raw) {
    return { valid: false, base: '', endpoint: '', modelsEndpoint: '', protocol, rawOverride: false, warnings };
  }

  const rawOverride = raw.endsWith('#');
  const candidate = rawOverride ? raw.slice(0, -1).trim() : raw;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      base: candidate,
      endpoint: '',
      modelsEndpoint: '',
      protocol,
      rawOverride,
      warnings: ['地址格式无效，请以 https:// 或局域网/校园网 http:// 开头'],
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    warnings.push('仅支持 https:// 或局域网/校园网 http:// 地址');
    return { valid: false, base: candidate, endpoint: '', modelsEndpoint: '', protocol, rawOverride, warnings };
  }

  if (parsed.protocol === 'http:' && !isCampusOrLanHost(parsed.hostname)) {
    warnings.push('公网地址请使用 HTTPS；HTTP 仅限本机、校园网或局域网');
    return { valid: false, base: candidate, endpoint: '', modelsEndpoint: '', protocol, rawOverride, warnings };
  }

  if (parsed.username || parsed.password) {
    warnings.push('请勿在地址中嵌入用户名或密码');
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  if (/\/v1\/v1(?:\/|$)/i.test(normalizedPath)) {
    warnings.push('检测到重复的 /v1/v1 路径，请移除多余的 /v1');
  }
  if (isTokenShark(id) && !rawOverride) warnings.push(...tokenSharkEndpointWarnings(parsed));

  const endpointUrl = new URL(parsed.toString());
  const modelsUrl = new URL(parsed.toString());

  if (rawOverride) {
    endpointUrl.pathname = normalizedPath || '/';
    modelsUrl.pathname = (normalizedPath.replace(/\/(?:chat\/completions|messages|models)$/, '') || '') + '/models';
  } else {
    const cleanPath = normalizedPath.replace(/\/(?:chat\/completions|messages|models)$/, '');
    const withVersion = anthropic && (!cleanPath || cleanPath === '/') ? '/v1' : cleanPath;
    endpointUrl.pathname = `${withVersion}${suffix}`;
    modelsUrl.pathname = `${withVersion}/models`;
  }

  return {
    valid: true,
    base: candidate.replace(/\/+$/, ''),
    endpoint: endpointUrl.toString(),
    modelsEndpoint: modelsUrl.toString(),
    protocol,
    rawOverride,
    warnings,
  };
}

/**
 * Maps raw HTTP / network / model errors into crisp actionable Chinese guidance.
 */
export function classifyApiError(message = '') {
  const msg = String(message || '');
  if (/认证失败|invalid api key|unauthorized|\b401\b/i.test(msg)) {
    return { code: 'auth', summary: 'API Key 无效或未填写', hint: '请核对密钥前后是否多余空格，或重新生成有效密钥。' };
  }
  if (/拒绝访问|forbidden|permission denied|\b403\b/i.test(msg)) {
    return { code: 'forbidden', summary: '接口拒绝访问（403）', hint: '请确认账户权限、区域限制或网关白名单设置。' };
  }
  if (/接口地址不存在|not found|\b404\b/i.test(msg)) {
    return { code: 'not_found', summary: '接口地址不存在（404）', hint: '请查看上方预览地址是否多出或缺少 /v1，必要时在末尾加 #。' };
  }
  if (/额度|rate.limit|quota|\b429\b/i.test(msg)) {
    return { code: 'quota', summary: '余额不足或触发限流（429）', hint: '请检查账户额度或稍等片刻后重试。' };
  }
  if (/模型不可用|model.{0,40}(?:not found|not supported|unavailable|does not exist)/i.test(msg)) {
    return { code: 'model', summary: '模型 ID 不存在或无权限', hint: '点击「获取模型列表」选择真实可用的模型 ID。' };
  }
  if (/长度上限|max_tokens|finish_reason/i.test(msg)) {
    return { code: 'length', summary: '输出达到长度上限', hint: '当前模型可能消耗较多思考 token，翻译已自动支持二分重试。' };
  }
  if (/非 JSON/i.test(msg)) {
    return { code: 'non_json', summary: '返回了非 JSON 网页内容', hint: '请检查是否被校园网登录页、代理或错误的 Base URL 拦截。' };
  }
  if (/CORS|Failed to fetch|NetworkError|Load failed|ENOTFOUND|ECONN|ETIMEDOUT|连接失败|\b50[234]\b/i.test(msg)) {
    return { code: 'network', summary: '无法连接到模型服务', hint: '请检查网络、校园网 VPN 或 HTTPS 地址；浏览器端可能受 CORS 限制。' };
  }
  if (/中止|取消|abort/i.test(msg)) {
    return { code: 'aborted', summary: '已取消请求', hint: '' };
  }
  return { code: 'unknown', summary: msg || '连接检测未通过', hint: '请核对 Base URL、模型 ID 与 API Key。' };
}