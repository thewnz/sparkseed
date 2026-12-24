const fileCommand = /\\(input|include|InputIfFileExists|includegraphics|verbatiminput|lstinputlisting)\*?(?:\s*\[[^\]]*\])?\s*\{([^}]*)\}|\\(input|include)\s+([^\s{}]+)/g;

export function blockedTexReason(source) {
  const text = String(source || '');
  if (/\\write18\b|\\ShellEscape\b/.test(text)) return '文稿里的外部命令没有执行。';
  if (/\\(?:openin|openout)(?![A-Za-z])/.test(text)) return '文稿里的直接文件读写没有执行。';
  for (const match of text.matchAll(fileCommand)) {
    const target = String(match[2] || match[4] || '').trim();
    if (unsafeTexPath(target)) return '文稿引用了编译目录以外的文件，已改用预览生成 PDF。';
  }
  return '';
}

export function sanitizePrintHtml(bodyHtml) {
  let html = String(bodyHtml || '<p></p>').slice(0, 1_500_000);
  html = html.replace(/<\/?(?:script|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, '');
  html = html.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s(?:href|src|xlink:href)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi, (full, _quoted, doubleQuoted, singleQuoted, bare) => {
    const value = String(doubleQuoted || singleQuoted || bare || '').trim();
    return /^data:image\//i.test(value) ? full : '';
  });
  return html;
}

function unsafeTexPath(value) {
  const target = String(value || '').trim().replaceAll('\\', '/');
  if (!target) return false;
  return target.startsWith('/') || target.startsWith('~') || /^[A-Za-z]:\//.test(target) || target.split('/').includes('..');
}
