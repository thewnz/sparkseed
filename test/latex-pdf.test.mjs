import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTexEngine } from '../desktop/latex-engine.mjs';
import { blockedTexReason, sanitizePrintHtml } from '../desktop/latex-guard.mjs';

test('没有 TeX 引擎时返回空路径，避免误编译', () => {
  assert.equal(findTexEngine({ PATH: '' }, 'linux'), '');
});

test('编译前拦住指向目录外的文件和外部命令', () => {
  assert.equal(blockedTexReason('\\section{引言}\n\\input{chapter}'), '');
  assert.match(blockedTexReason('\\input{/etc/passwd}'), /目录以外/);
  assert.match(blockedTexReason('\\includegraphics{../secret.png}'), /目录以外/);
  assert.match(blockedTexReason('\\write18{echo hi}'), /外部命令/);
  assert.match(blockedTexReason('\\openin1=notes.txt'), /文件读写/);
});

test('打印预览会去掉脚本和外部资源地址', () => {
  const html = sanitizePrintHtml('<p onclick="alert(1)">正文</p><script>alert(1)</script><img src="file:///tmp/secret.png"><img src="data:image/png;base64,abc">');
  assert.match(html, /正文/);
  assert.doesNotMatch(html, /script|onclick|file:\/\/\/tmp\/secret/);
  assert.match(html, /data:image\/png;base64,abc/);
});
