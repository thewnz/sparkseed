// 从各服务商 /models 官方列表与本机 CLI 列表里挑出最新主推模型：过滤非对话/非图像用途，按旗舰优先级排序。
const nonChat = /(embedding|whisper|tts|transcri|moderation|rerank|dall-e|gpt-image|imagen|flux|stable-diffusion|^sd\d|audio|realtime|^image)/i;
const imageCapable = /(gpt-image|dall-e|image-gen|imagen|flux|stable-diffusion|^sd\d|seedream|kolors|image-01|minimax-h\d|hailuo)/i;
const lessPreferred = /(mini|small|nano|tiny|embedding|guard|8k|4k|32k|1\.5b|7b|-low$)/i;

// 每个服务商的官方主推优先级（正则从高到低）。列表仍以官方 /models 或 CLI 实时返回为准，这里只决定展示顺序。
const flagshipHints = {
  openai: ['^gpt-[6-9]', '^gpt-5', '^o[3-9]', '^gpt-4\\.1(?!-mini)', '^gpt-4o$', '^gpt-4o-(?!mini)'],
  codex: ['^gpt-[6-9]', '^gpt-5', '^o[3-9]', '^gpt-4\\.1(?!-mini)', '^gpt-4o$'],
  deepseek: ['(?:^|/)deepseek-v[4-9]', '^deepseek-reasoner$', '^deepseek-chat$', '(?:^|/)deepseek-v3'],
  kimi: ['^kimi-code/k[3-9]', '(?:^|/)kimi-k[3-9]', '^kimi-code/kimi-for-coding', '(?:^|/)deepseek-v[4-9]', '(?:^|/)glm-[5-9]', '(?:^|/)qwen(?:[4-9]|3\\.[5-9])', '^kimi-k2', '^kimi-latest'],
  'kimi-api': ['^kimi-k[3-9]', '^kimi-k2', '^kimi-latest', '^moonshot-v1-128k', '^moonshot-v1-32k'],
  qwen: ['^qwen[4-9]', '^qwen3\\.[5-9].*max', '^qwen3-max', '^qwen-max-latest$', '^qwen-max$', '^qwen3', '^qwen-plus-latest$', '^qwen-plus$', '^qwen-turbo-latest$'],
  zhipu: ['^glm-[5-9]', '^glm-4\\.6', '^glm-4\\.5', '^glm-4-plus'],
  doubao: ['doubao-2', 'doubao-1\\.5-pro', 'doubao-pro', 'doubao-.*thinking'],
  minimax: ['^MiniMax-M[3-9]', '^MiniMax-M2', '^MiniMax-Text-01', '^abab6\\.5'],
  siliconflow: ['DeepSeek-V[4-9]', 'DeepSeek-V3', 'DeepSeek-R1', 'Qwen[4-9]', 'Qwen3', 'Qwen2\\.5-72B'],
  openrouter: ['openai/gpt-[6-9]', 'anthropic/claude-opus-[5-9]', 'google/gemini-[3-9]', 'openai/gpt-5', 'anthropic/claude-opus-4', 'google/gemini-2\\.5-pro', 'openai/gpt-4\\.1'],
  anthropic: ['^claude-opus-[5-9]', '^claude-sonnet-[5-9]', '^claude-opus-4', '^claude-sonnet-4', '^claude-3-7-sonnet', '^claude-3-5'],
  claude: ['^claude-opus-[5-9]', '^claude-sonnet-[5-9]', '^claude-opus-4', '^claude-sonnet-4', '^opus$', '^sonnet$', '^haiku$'],
  gemini: ['^gemini-[3-9].*pro', '^gemini-[3-9]', '^gemini-2\\.5-pro', '^gemini-2\\.5-flash', '^gemini-2\\.0'],
  agy: ['^gemini-[4-9]-neon', '^claude-opus-[5-9]', '^claude-sonnet-[5-9]', '^gemini-[4-9]-carbon', '^gemini-pro-orchestrator', '^gemini-[4-9]-hydrogen', '^gemini-helium', '^gemini-[23]', '^claude-'],
  xai: ['^grok-[4-9](?!-mini)', '^grok-3(?!-mini)', '^grok-3-mini', '^grok-2'],
  mistral: ['^mistral-large', '^mistral-medium', '^pixtral-large', '^codestral'],
  groq: ['llama-4', 'llama-3\\.3-70b', 'qwen-qwq', 'deepseek-r1', 'llama-3\\.1-70b'],
  together: ['DeepSeek-V[4-9]', 'DeepSeek-V3', 'DeepSeek-R1', 'Llama-4', 'Llama-3\\.3-70B', 'Qwen2\\.5-72B'],
  perplexity: ['^sonar-reasoning-pro', '^sonar-pro', '^sonar-reasoning', '^sonar$'],
  stepfun: ['^step-3', '^step-2-16k', '^step-2', '^step-1o', '^step-1v'],
  yi: ['^yi-lightning', '^yi-large', '^yi-vision'],
  qianfan: ['^ernie-5', '^ernie-4\\.5', '^ernie-4\\.0', '^ernie-x1'],
  spark: ['^4\\.0Ultra', '^max-32k', '^generalv3\\.5'],
  'custom-anthropic': ['^claude-opus-[5-9]', '^claude-sonnet-[5-9]', '^claude-opus-4', '^claude-sonnet-4', '^deepseek-chat', '^glm-[45]'],
};

function versionScore(id) {
  // 忽略 128k / 256k / 1m 等上下文窗口后缀数字，避免误把上下文长度当成更高版本号。
  const cleaned = String(id).replace(/(?:^|[-_])\d+(?:\.\d+)?[km](?=$|[-_])/gi, '');
  const numbers = cleaned.match(/\d+(?:\.\d+)?/g) || [];
  return numbers.slice(0, 3).reduce((score, value, index) => score + Number(value) * [100, 10, 1][index], 0);
}

function tierBonus(id) {
  if (/-xhigh$/i.test(id)) return 1.2;
  if (/-high$/i.test(id)) return 1.5;
  if (/-pro$/i.test(id) || /-max/i.test(id)) return 1.0;
  if (/-medium$/i.test(id)) return 0.5;
  return 0;
}

function uniqueStrings(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map(item => typeof item === 'string' ? item.trim() : '')
    .filter(id => id && !seen.has(id) && seen.add(id));
}

export function rankTextModels(presetId, list) {
  const all = uniqueStrings(list);
  const hints = flagshipHints[presetId] || [];
  let pool = all.filter(id => !nonChat.test(id));
  if (!pool.length) pool = all;
  if (!pool.length) return { models: [], recommended: '' };
  const score = id => {
    for (let index = 0; index < hints.length; index++) {
      if (new RegExp(hints[index], 'i').test(id)) {
        return 1000 - index * 10 + Math.min(8, versionScore(id) / 100) + tierBonus(id) - (lessPreferred.test(id) ? 5 : 0);
      }
    }
    return versionScore(id) + (/-latest$/i.test(id) ? 5 : 0) + tierBonus(id) - (lessPreferred.test(id) ? 40 : 0);
  };
  const models = [...pool].sort((a, b) => score(b) - score(a));
  return { models, recommended: models[0] };
}

export function rankImageModels(presetId, list) {
  // 未读到官方列表时只推荐已验证可用的模型；H3 等新模型保留为手填候选。
  const fallback = presetId === 'minimax' || presetId === 'minimax-image' ? ['image-01', 'MiniMax-H3'] : ['gpt-image-2.5-sunburst'];
  const pool = uniqueStrings(list).filter(id => imageCapable.test(id));
  const score = id => (/^gpt-image/i.test(id) ? 1000 : /^minimax-h\d/i.test(id) ? 960 : /hailuo/i.test(id) ? 900 :
    /^dall-e/i.test(id) ? 100 : /^image-0/i.test(id) ? 500 : 0)
    + versionScore(id) / 100 - (lessPreferred.test(id) ? 5 : 0);
  const models = pool.length ? pool.sort((a, b) => score(b) - score(a)) : fallback;
  return { models, recommended: models[0] };
}
