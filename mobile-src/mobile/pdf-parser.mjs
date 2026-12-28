import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline';
import { extractPageBlocks } from '../pdf-layout.mjs';

const MAX_EXTRACTED_PAGES = 120;

async function withPdfDocument(bytes, fn) {
  const data = bytes instanceof Uint8Array
    ? bytes.slice()
    : bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes.slice(0))
      : new Uint8Array(bytes || 0);
  const worker = new PdfWorker();
  let task;
  try {
    GlobalWorkerOptions.workerPort = worker;
    try {
      task = getDocument({ data, useWorkerFetch: false, isEvalSupported: false });
    } finally {
      GlobalWorkerOptions.workerPort = null;
    }
    const doc = await task.promise;
    return await fn(doc);
  } finally {
    if (task) await task.destroy().catch(() => {});
    worker.terminate();
  }
}

function itemsToLines(items) {
  const lines = [];
  let buf = '';
  let lastY = null;
  for (const item of items || []) {
    const str = typeof item?.str === 'string' ? item.str : '';
    const y = Array.isArray(item?.transform) ? Number(item.transform[5]) : null;
    if (lastY !== null && y !== null && Math.abs(lastY - y) > 18 && buf.trim()) {
      lines.push(buf.trim());
      lines.push('');
      buf = '';
    }
    if (str) buf += buf && !buf.endsWith(' ') && !str.startsWith(' ') ? ` ${str}` : str;
    if (item?.hasEOL) {
      if (buf.trim()) lines.push(buf.trim());
      buf = '';
    }
    if (y !== null) lastY = y;
  }
  if (buf.trim()) lines.push(buf.trim());
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function parseMobilePdfBytes(bytes, filename = 'document.pdf') {
  return withPdfDocument(bytes, async doc => {
    const pageCount = Number(doc.numPages) || 0;
    let title = '';
    let author = '';
    try {
      const meta = await doc.getMetadata();
      title = String(meta?.info?.Title || '').trim();
      author = String(meta?.info?.Author || '').trim();
    } catch { /* metadata optional */ }

    const pages = [];
    const limit = Math.min(pageCount, MAX_EXTRACTED_PAGES);
    let parsedTitle = '';
    for (let i = 1; i <= limit; i++) {
      let page = null;
      try {
        page = await doc.getPage(i);
        const tc = await page.getTextContent();
        const blocks = extractPageBlocks(tc, page.getViewport({ scale: 1 }), i);
        if (i === 1) parsedTitle = blocks.find(b => b.kind === 'title')?.text || '';
        const text = blocks.length ? blocks.map(b => b.text).join('\n\n') : itemsToLines(tc.items);
        pages.push({ page: i, text: text.slice(0, 24000) });
      } catch {
        pages.push({ page: i, text: '' });
      } finally {
        try { page?.cleanup?.(); } catch {}
      }
    }

    const fallbackTitle = String(filename || '未命名文献.pdf').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    const hasText = pages.some(p => p.text.length > 0);
    return {
      title: (title && !/^(?:untitled|microsoft word|document\d*|.*\.(?:pdf|docx?|tex|dvi))$/i.test(title) ? title : '') || parsedTitle || fallbackTitle || '未命名文献',
      author,
      pageCount,
      truncated: pageCount > MAX_EXTRACTED_PAGES,
      pages,
      status: hasText ? 'ready' : 'empty',
    };
  });
}

export async function sha256Hex(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', arr);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let hash = 0;
  for (let i = 0; i < arr.length; i++) hash = ((hash << 5) - hash + arr[i]) | 0;
  return `fb-${(hash >>> 0).toString(16)}-${arr.byteLength}`;
}
