// Safe web research fetch tool for Sparkseed Work Mode.
// Blocks private/metadata IPs (SSRF guard), strips HTML noise cleanly,
// and enforces strict timeout & response size limits.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const MAX_FETCH_BYTES = 512_000;
const MAX_RETURN_CHARS = 20_000;
const MAX_REDIRECTS = 5;

function isPrivateIpv4(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (['localhost', 'localhost.', '169.254.169.254', 'metadata.google.internal', '::', '::1', '0.0.0.0'].includes(h)) return true;
  if (h.endsWith('.localhost') || h.endsWith('.localhost.')) return true;
  if (h.startsWith('::ffff:')) {
    const rest = h.slice(7);
    if (isPrivateIpv4(rest)) return true;
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return isPrivateIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
    }
    return true;
  }
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(h) || /^fe[89ab][0-9a-f]:/i.test(h) || /^64:ff9b:/i.test(h)) return true;
  if (isPrivateIpv4(h)) return true;
  return false;
}

export function validateWebUrl(raw, { allowLocal = true } = {}) {
  let url;
  try { url = new URL(String(raw ?? '').trim()); } catch { throw new Error('请填写合法的网页 URL。'); }
  const host = url.hostname.toLowerCase();
  const isLocal = ['localhost', 'localhost.', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost') || host.endsWith('.localhost.');
  if (url.username || url.password) throw new Error('拒绝访问包含账号凭据的 URL。');
  if (isLocal && !allowLocal) throw new Error('安全限制：禁止访问或重定向至本机服务地址。');
  if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
    throw new Error('仅允许访问 HTTPS 网页（本机调试可用 HTTP）。');
  }
  if (!isLocal && isPrivateHost(host)) {
    throw new Error('安全限制：禁止访问内网或元数据地址。');
  }
  return url;
}

function stripPairedBlocks(input, openToken, closeToken) {
  const lower = input.toLowerCase();
  const openLen = openToken.length;
  const closeLen = closeToken.length;
  let out = '';
  let pos = 0;
  while (pos < input.length) {
    const start = lower.indexOf(openToken, pos);
    if (start === -1) {
      out += input.slice(pos);
      break;
    }
    out += input.slice(pos, start) + ' ';
    const end = lower.indexOf(closeToken, start + openLen);
    if (end === -1) break;
    pos = end + closeLen;
  }
  return out;
}

export function htmlToReadableText(html) {
  let stripped = String(html ?? '');
  stripped = stripPairedBlocks(stripped, '<!--', '-->');
  stripped = stripPairedBlocks(stripped, '<script', '</script>');
  stripped = stripPairedBlocks(stripped, '<style', '</style>');
  stripped = stripPairedBlocks(stripped, '<noscript', '</noscript>');
  return stripped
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
        let currentUrl = validateWebUrl(args?.url, { allowLocal: false });
        const initialLocal = false;
        const timeoutSignal = AbortSignal.timeout(12_000);
        const sig = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
        const checkDns = async urlObj => {
          const host = urlObj.hostname.replace(/^\[|\]$/g, '');
          if (isIP(host)) return;
          const records = await lookup(host, { all: true, verbatim: true });
          for (const rec of Array.isArray(records) ? records : []) {
            if (rec?.address && isPrivateHost(rec.address)) {
              throw new Error('安全限制：禁止访问或重定向至内网或元数据地址。');
            }
          }
        };
        let res;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          await checkDns(currentUrl);
          res = await fetch(currentUrl.href, {
            signal: sig,
            redirect: 'manual',
            headers: { 'User-Agent': 'Sparkseed-Work-Agent/0.5' },
          });
          if (res.status >= 300 && res.status < 400) {
            const loc = res.headers.get('location');
            await res.body?.cancel?.().catch(() => {});
            if (!loc) throw new Error(`网页重定向缺少目标地址（HTTP ${res.status}）`);
            if (hop === MAX_REDIRECTS) throw new Error('网页重定向次数过多，已停止。');
            currentUrl = validateWebUrl(new URL(loc, currentUrl).href, { allowLocal: initialLocal });
            continue;
          }
          break;
        }
        if (!res.ok) {
          await res.body?.cancel?.().catch(() => {});
          throw new Error(`网页请求失败：HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (/^(image|video|audio)\/|application\/(octet-stream|pdf|zip)/i.test(contentType)) {
          await res.body?.cancel?.().catch(() => {});
          throw new Error(`不支持读取二进制内容（${contentType}）。`);
        }
        let raw = '';
        if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
          const chunks = [];
          let total = 0;
          for await (const chunk of res.body) {
            const bytes = Buffer.from(chunk);
            const remain = MAX_FETCH_BYTES - total;
            if (remain <= 0) {
              await res.body?.cancel?.().catch(() => {});
              break;
            }
            chunks.push(bytes.length > remain ? bytes.subarray(0, remain) : bytes);
            total += Math.min(bytes.length, remain);
            if (total >= MAX_FETCH_BYTES) {
              await res.body?.cancel?.().catch(() => {});
              break;
            }
          }
          raw = Buffer.concat(chunks).toString('utf8');
        } else {
          raw = (await res.text()).slice(0, MAX_FETCH_BYTES);
        }
        const text = /html/i.test(contentType) ? htmlToReadableText(raw) : raw.trim();
        return text.length > MAX_RETURN_CHARS
          ? text.slice(0, MAX_RETURN_CHARS) + `\n...（已截断，原长 ${text.length} 字符）`
          : (text || '（网页返回空内容）');
      },
    },
  ];
}
