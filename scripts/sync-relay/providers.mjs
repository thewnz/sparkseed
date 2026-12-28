// Email delivery for the Sparkseed account service.
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

const MAIL_HOSTS = {
  'qq.com': ['smtp.qq.com', 'QQ 邮箱'],
  'foxmail.com': ['smtp.qq.com', 'QQ 邮箱'],
  'vip.qq.com': ['smtp.qq.com', 'QQ 邮箱'],
  '163.com': ['smtp.163.com', '网易邮箱'],
  '126.com': ['smtp.126.com', '网易邮箱'],
  'yeah.net': ['smtp.yeah.net', '网易邮箱'],
  'vip.163.com': ['smtp.vip.163.com', '网易邮箱'],
  'vip.126.com': ['smtp.vip.126.com', '网易邮箱'],
  'gmail.com': ['smtp.gmail.com', 'Gmail'],
  'aliyun.com': ['smtp.aliyun.com', '阿里邮箱'],
  'sina.com': ['smtp.sina.com', '新浪邮箱'],
  'sina.cn': ['smtp.sina.com', '新浪邮箱'],
  'sohu.com': ['smtp.sohu.com', '搜狐邮箱'],
  '139.com': ['smtp.139.com', '139 邮箱'],
  '189.cn': ['smtp.189.cn', '189 邮箱'],
  'icloud.com': ['smtp.mail.me.com', 'iCloud 邮件', 587],
};
const ADDRESS = /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\]+$/;
const b64 = text => Buffer.from(text, 'utf8').toString('base64');
const encodedWord = text => `=?UTF-8?B?${b64(text)}?=`;
const smtpError = (message, providerCode, stage = '') => Object.assign(new Error(message), { providerCode: String(providerCode), stage });

export function verificationMail({ from, to, code, purpose, now = new Date() }) {
  const action = { login: '登录 Sparkseed', bind: '更换 Sparkseed 登录邮箱', verify: '验证 Sparkseed 账户', test: '测试 Sparkseed 发信邮箱' }[purpose] || '验证身份';
  const text = [
    `你正在${action}，验证码是：`, '', code, '',
    '验证码 10 分钟内有效，请不要告诉他人。',
    '如果这不是你本人的操作，忽略这封邮件即可。', '',
  ].join('\r\n');
  const domain = from.split('@')[1];
  return [
    `From: ${encodedWord('Sparkseed')} <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodedWord(`Sparkseed 验证码 ${code}`)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    b64(text).match(/.{1,76}/g).join('\r\n'),
    '',
  ].join('\r\n');
}

/**
 * Minimal SMTP submission. Port 465 uses implicit TLS; other ports require STARTTLS.
 * Without a recipient it only checks that the mailbox accepts the credentials.
 */
export function smtpSend({ host, port = 465, user, password, to, message, connect, upgrade = socket => tls.connect({ socket, servername: host }), timeout = 15_000 }) {
  return new Promise((ok, no) => {
    const starttls = port !== 465 && !connect;
    let socket = connect ? connect({ host, port, servername: host })
      : starttls ? net.connect({ host, port }) : tls.connect({ host, port, servername: host });
    let buffer = '';
    let lines = [];
    let waiter = null;
    let settled = false;
    let stage = 'connect';
    const replies = [];
    const finish = err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) { err.stage ||= stage; no(err); } else ok();
    };
    const timer = setTimeout(() => finish(smtpError('smtp timeout', 'timeout')), timeout);
    const attach = current => {
      current.on('error', err => { if (current === socket) finish(smtpError('smtp connection', err.code || 'connect')); });
      current.on('close', () => { if (current === socket) finish(smtpError('smtp closed', 'closed')); });
      current.on('data', chunk => {
        if (current !== socket) return;
        buffer += chunk.toString('utf8');
        if (buffer.length > 64 * 1024) { finish(smtpError('smtp reply', 'reply')); return; }
        let end;
        while ((end = buffer.indexOf('\r\n')) >= 0) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          lines.push(line.slice(4));
          if (/^\d{3}(?: |$)/.test(line)) {
            const reply = { status: Number(line.slice(0, 3)), text: lines.join('\n') };
            lines = [];
            if (waiter) { const w = waiter; waiter = null; w(reply); } else replies.push(reply);
          }
        }
      });
    };
    attach(socket);
    const expect = async (...codes) => {
      const reply = replies.length ? replies.shift() : await new Promise(r => { waiter = r; });
      if (!codes.includes(reply.status)) throw smtpError(`smtp ${reply.status}`, reply.status);
      return reply.text;
    };
    const say = (line, ...codes) => { socket.write(`${line}\r\n`); return expect(...codes); };
    (async () => {
      const hello = `EHLO ${user.split('@')[1]}`;
      await expect(220);
      let caps = await say(hello, 250);
      if (starttls) {
        if (!/STARTTLS/i.test(caps)) throw smtpError('smtp tls', 'no-tls');
        await say('STARTTLS', 220);
        const plain = socket;
        socket = upgrade(plain);
        attach(socket);
        buffer = '';
        lines = [];
        caps = await say(hello, 250);
      }
      stage = 'auth';
      const auth = caps.split('\n').find(l => /^AUTH[ =]/i.test(l)) || 'AUTH LOGIN';
      if (/\bLOGIN\b/i.test(auth) || !/\bPLAIN\b/i.test(auth)) {
        await say('AUTH LOGIN', 334);
        await say(b64(user), 334);
        await say(b64(password), 235);
      } else {
        await say(`AUTH PLAIN ${b64(`\0${user}\0${password}`)}`, 235);
      }
      if (to) {
        stage = 'sender';
        await say(`MAIL FROM:<${user}>`, 250);
        stage = 'recipient';
        await say(`RCPT TO:<${to}>`, 250, 251);
        stage = 'data';
        await say('DATA', 354);
        await say(`${message.replace(/\r\n$/, '').replace(/^\./gm, '..')}\r\n.`, 250);
      }
      socket.write('QUIT\r\n');
      finish();
    })().catch(finish);
  });
}

/** email: { user, password (授权码), host?, port? } */
export function createEmailProvider(email, send = smtpSend) {
  const user = String(email?.user || '').trim();
  let password = String(email?.password || '').trim();
  if (!ADDRESS.test(user) || !password) return null;
  const domain = user.split('@')[1].toLowerCase();
  if (domain === 'gmail.com') password = password.replace(/\s+/g, '');
  const known = Object.hasOwn(MAIL_HOSTS, domain) ? MAIL_HOSTS[domain] : null;
  let host = String(email.host || known?.[0] || '').trim().toLowerCase();
  let port = Number(email.port) || (email.host ? 465 : known?.[2] || 465);
  const withPort = host.match(/^(.+):(\d{2,5})$/);
  if (withPort) { host = withPort[1]; port = Number(withPort[2]); }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) return null;
  const creds = { host, port, user, password };
  return {
    name: email.name || known?.[1] || '邮件服务',
    host,
    port,
    verify: () => send({ ...creds }),
    async send(to, code, purpose) {
      if (!ADDRESS.test(to)) throw smtpError('address', 'address', 'recipient');
      const message = verificationMail({ from: user, to, code, purpose });
      try { await send({ ...creds, to, message }); }
      catch (err) {
        // Retry once when the connection dropped before anything was sent.
        if (err?.stage !== 'connect' || err.providerCode === 'timeout' || err.providerCode === 'no-tls' || /^5/.test(err.providerCode)) throw err;
        await send({ ...creds, to, message });
      }
    },
  };
}
