// Safe web research fetch tool for Sparkseed Work Mode.
// Blocks private/metadata IPs (SSRF guard), strips HTML noise cleanly,
// and enforces strict timeout & response size limits.

const MAX_FETCH_BYTES = 512_000;
const MAX_RETURN_CHARS = 20_000;

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  if (!h) return true;
  if (['169.254.169.254', 'metadata.google.internal'].includes(h)) return true;
  if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export function validateWebUrl(raw) {
  let url;
  try { url = new URL(String(raw ?? '').trim()); } catch { throw new Error('请填写合法的网页 URL。'); }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password) throw new Error('拒绝访问包含账号凭据的 URL。');
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    throw new Error('仅允许访问 HTTPS 网页（本机调试可用 HTTP）。');
  }
  if (!isLocal && isPrivateHost(url.hostname)) {
    throw new Error('安全限制：禁止访问内网或元数据地址。');
  }
  return url;
}

export function htmlToReadableText(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function createWebTools() {
  return [
    {
      name: 'web_fetch',
      description: '读取指定公开 HTTPS 网页的正文文本（自动去除脚本与标签，只读）。',
      requiresApproval: false,
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: '完整 https:// 地址' } },
        required: ['url'],
      },
      async execute(args, { signal } = {}) {
        const url = validateWebUrl(args?.url);
        const timeoutSignal = AbortSignal.timeout(12_000);
        const sig = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
        const res = await fetch(url.href, {
          signal: sig,
          headers: { 'User-Agent': 'Sparkseed-Work-Agent/0.5' },
        });
        if (!res.ok) throw new Error(`网页请求失败：HTTP ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        const raw = (await res.text()).slice(0, MAX_FETCH_BYTES);
        const text = /html/i.test(contentType) ? htmlToReadableText(raw) : raw.trim();
        return text.length > MAX_RETURN_CHARS
          ? text.slice(0, MAX_RETURN_CHARS) + `\n...（已截断，原长 ${text.length} 字符）`
          : (text || '（网页返回空内容）');
      },
    },
  ];
}
