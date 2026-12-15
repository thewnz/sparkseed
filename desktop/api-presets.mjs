// 精简主流大模型官方兼容接口预设 + 校园网预留位 + 自定义多服务扩展。
export const apiPresets = [
  {
    id: 'ahau-tokenshark',
    label: '安农 Token鲨（校园网）',
    base: '',
    model: '',
    protocol: 'openai',
    campus: true,
    placeholderBase: 'https://<校内 Token鲨 地址>/v1（支持校园网 HTTPS 或校内 HTTP）',
    placeholderModel: '填入 Token鲨 平台分配的模型 ID，如 deepseek-chat / qwen-plus',
    hint: '需连接安徽农业大学校园网或校园 VPN 后使用。地址、模型与密钥均已预留空位，接入校园网后按实际分配填写即可，软件不会在后台自动探测。',
  },
  { id: 'openai', label: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o', protocol: 'openai' },
  { id: 'anthropic', label: 'Anthropic Claude', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5', protocol: 'anthropic' },
  { id: 'gemini', label: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash', protocol: 'openai' },
  { id: 'deepseek', label: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', protocol: 'openai' },
  { id: 'qwen', label: '通义千问 Qwen', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', protocol: 'openai' },
  { id: 'zhipu', label: '智谱 GLM', base: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus', protocol: 'openai' },
  { id: 'custom', label: '自定义 OpenAI 兼容', base: '', model: '', protocol: 'openai' },
  { id: 'custom-anthropic', label: '自定义 Anthropic 兼容', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5', protocol: 'anthropic' },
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