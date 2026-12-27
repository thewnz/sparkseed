import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker&inline';

export function pdfBytes(value) {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value?.type === 'Buffer' && Array.isArray(value.data)) return Uint8Array.from(value.data);
  if (typeof value === 'string') {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  return null;
}

export async function renderPdfPages(bytes) {
  const worker = new PdfWorker();
  GlobalWorkerOptions.workerPort = worker;
  let task;
  const pages = [];
  try {
    task = getDocument({ data: bytes.slice(), useWorkerFetch: false, isEvalSupported: false });
    GlobalWorkerOptions.workerPort = null;
    const pdf = await task.promise;
    for (let number = 1; number <= pdf.numPages; number++) {
      let page = null;
      const canvas = document.createElement('canvas');
      try {
        page = await pdf.getPage(number);
        const viewport = page.getViewport({ scale: 1.35 });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await page.render({ canvas, viewport }).promise;
        pages.push(canvas.toDataURL('image/jpeg', 0.86));
      } finally {
        canvas.width = 0;
        canvas.height = 0;
        try { page?.cleanup?.(); } catch {}
      }
    }
  } finally {
    GlobalWorkerOptions.workerPort = null;
    if (task) await task.destroy().catch(() => {});
    worker.terminate();
  }
  return pages;
}

export async function sheetsToPdf(sheetElements) {
  const pages = [];
  for (const sheet of sheetElements) {
    const canvas = await rasterize(sheet);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) continue;
    pages.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    });
  }
  return pages.length ? jpegPdf(pages) : null;
}

async function rasterize(element) {
  const width = Math.max(1, Math.ceil(element.offsetWidth));
  const height = Math.max(1, Math.ceil(element.offsetHeight));
  try {
    const clone = element.cloneNode(true);
    inlineTree(element, clone);
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    const html = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
    const image = new Image();
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('页面无法转成 PDF。'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    return paintText(element, width, height);
  }
}

function inlineTree(source, target) {
  if (source.nodeType !== 1 || target.nodeType !== 1) return;
  const computed = getComputedStyle(source);
  let css = '';
  for (const name of ['box-sizing', 'display', 'margin', 'padding', 'font', 'font-size', 'font-weight', 'font-style', 'font-family', 'line-height', 'text-align', 'color', 'white-space', 'overflow-wrap', 'word-break', 'vertical-align', 'position', 'top', 'left', 'width', 'height', 'border', 'background']) {
    css += `${name}:${computed.getPropertyValue(name)};`;
  }
  target.setAttribute('style', css);
  const sourceKids = source.children;
  const targetKids = target.children;
  for (let index = 0; index < sourceKids.length; index++) inlineTree(sourceKids[index], targetKids[index]);
}

function paintText(element, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext('2d');
  context.scale(2, 2);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#1c2430';
  context.font = '15px "Noto Serif SC", "Songti SC", serif';
  const text = (element.innerText || '').replace(/\n{3,}/g, '\n\n');
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const char of paragraph) {
      const next = line + char;
      if (context.measureText(next).width > width - 76) {
        lines.push(line);
        line = char;
      } else line = next;
    }
    lines.push(line);
  }
  lines.slice(0, 36).forEach((line, index) => context.fillText(line, 38, 52 + index * 24));
  return canvas;
}

function jpegPdf(pages) {
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let offset = 0;
  const push = bytes => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushText = text => push(encoder.encode(text));
  pushText('%PDF-1.4\n');
  const pageIds = pages.map((_, index) => 3 + index * 3);
  const add = (id, body, stream) => {
    offsets[id] = offset;
    pushText(`${id} 0 obj\n${body}\n`);
    if (stream) {
      pushText('stream\n');
      push(stream);
      pushText('\nendstream\n');
    }
    pushText('endobj\n');
  };
  add(1, '<< /Type /Catalog /Pages 2 0 R >>');
  add(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach((page, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const content = `q 595.28 0 0 841.89 0 0 cm /Im0 Do Q`;
    add(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${contentId} 0 R /Resources << /XObject << /Im0 ${imageId} 0 R >> >> >>`);
    add(contentId, `<< /Length ${content.length} >>`, encoder.encode(content));
    add(imageId, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>`, page.jpeg);
  });
  const xref = offset;
  const size = 3 + pages.length * 3;
  pushText(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let id = 1; id < size; id++) pushText(`${String(offsets[id] || 0).padStart(10, '0')} 00000 n \n`);
  pushText(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const output = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}
