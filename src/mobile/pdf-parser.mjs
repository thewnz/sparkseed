import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline';

const MAX_EXTRACTED_PAGES = 120;

async function withPdfDocument(bytes, fn) {
  const data = bytes instanceof Uint8Array
    ? bytes.slice()
    : bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes.slice(0))
      : new Uint8Array(bytes || 0);
  const worker = new PdfWorker();
  GlobalWorkerOptions.workerPort = worker;
  let task;
  try {
    task = getDocument({ data, useWorkerFetch: false, isEvalSupported: false });
  } finally {
    GlobalWorkerOptions.workerPort = null;
  }
  try {
    const doc = await task.promise;
    return await fn(doc);
  } finally {
    if (task) await task.destroy().catch(() => {});
    worker.terminate();
  }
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
    for (let i = 1; i <= limit; i++) {
      try {
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        const text = tc.items
          .map(item => (typeof item?.str === 'string' ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        pages.push({ page: i, text });
      } catch {
        pages.push({ page: i, text: '' });
      }
    }

    const fallbackTitle = String(filename || '未命名文献.pdf').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    const hasText = pages.some(p => p.text.length > 0);
    return {
      title: title || fallbackTitle || '未命名文献',
      author,
      pageCount,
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
