import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  blankDiagramXml, diagramEdges, diagramShapes, diagramSvg, drawioEditorUrl, drawioEmbedOrigin,
  flowchartTemplateXml, readDiagrams, removeDiagram, renameShape, uniqueTitle, upsertDiagram,
} from './drawio-diagrams.mjs';
import { safeGet, safeSet } from './safe-storage.mjs';
import './studio-drawio.css';

function LocalBoard({ shapes, edges, shapeById, editingId, editingText, setEditingText, setEditingId, onRename }) {
  const host = useRef(null);
  const extent = useMemo(() => ({
    width: Math.max(320, 0, ...shapes.map(shape => shape.x + shape.width + 28)),
    height: Math.max(240, 0, ...shapes.map(shape => shape.y + shape.height + 28)),
  }), [shapes]);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const node = host.current;
    if (!node) return undefined;
    const sync = () => setScale(Math.min(1, Math.max(0.4, (node.clientWidth || extent.width) / extent.width)));
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(node);
    return () => observer.disconnect();
  }, [extent.width]);
  return <div className="studio-drawio-board" ref={host} style={{ minHeight: Math.max(280, Math.round(extent.height * scale)) }}>
    <div className="studio-drawio-canvas" style={{ width: extent.width, height: extent.height, transform: `scale(${scale})` }}>
      <svg className="studio-drawio-edges" aria-hidden="true">
        {edges.map(edge => {
          const from = shapeById.get(edge.source);
          const to = shapeById.get(edge.target);
          if (!from || !to) return null;
          return <line key={edge.id} x1={from.x + from.width} y1={from.y + from.height / 2} x2={to.x} y2={to.y + to.height / 2} />;
        })}
      </svg>
      {shapes.map(shape => editingId === shape.id
        ? <input key={shape.id} className="studio-drawio-shape" style={{ left: shape.x, top: shape.y, width: shape.width, height: shape.height }}
          value={editingText} autoFocus aria-label="节点文字"
          onChange={event => setEditingText(event.target.value)}
          onBlur={() => onRename(shape.id)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
        : <button key={shape.id} type="button" className="studio-drawio-shape"
          style={{ left: shape.x, top: shape.y, width: shape.width, height: shape.height }}
          onClick={() => { setEditingId(shape.id); setEditingText(shape.value || ''); }}>{shape.value || '未命名节点'}</button>)}
      {!shapes.length && <p>暂无节点</p>}
    </div>
  </div>;
}

function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function newId() {
  return `draw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function fileStem(title) {
  return (title || '图稿').replace(/[\\/:*?"<>|]+/g, '_');
}

async function svgToPng(svg) {
  const image = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('PNG 没有生成成功。'));
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, image.width * 2);
    canvas.height = Math.max(1, image.height * 2);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function StudioDrawio() {
  const frame = useRef(null);
  const exportTimer = useRef(null);
  const readyRef = useRef(false);
  const connectTimer = useRef(null);
  const [diagrams, setDiagrams] = useState(() => readDiagrams());
  const [activeId, setActiveId] = useState(() => readDiagrams()[0]?.id || '');
  const [ready, setReady] = useState(false);
  const [diagramReady, setDiagramReady] = useState(false);
  const diagramReadyRef = useRef(false);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingDelete, setPendingDelete] = useState('');
  const [railOpen, setRailOpen] = useState(() => safeGet('sparkseed.studio.drawio.rail') !== 'false');
  const [editingId, setEditingId] = useState('');
  const [editingText, setEditingText] = useState('');
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [isDarkTheme, setIsDarkTheme] = useState(() => ['graphite', 'black'].includes(document.documentElement.dataset.palette));
  useEffect(() => {
    const syncTheme = () => setIsDarkTheme(['graphite', 'black'].includes(document.documentElement.dataset.palette));
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] });
    return () => observer.disconnect();
  }, []);
  const active = diagrams.find(item => item.id === activeId) || null;
  const shapes = useMemo(() => diagramShapes(active?.xml || ''), [active?.xml]);
  const edges = useMemo(() => diagramEdges(active?.xml || ''), [active?.xml]);
  const shapeById = useMemo(() => new Map(shapes.map(shape => [shape.id, shape])), [shapes]);

  function persist(next) {
    const saved = upsertDiagram(next);
    setDiagrams(readDiagrams());
    setActiveId(saved.id);
    return saved;
  }

  function create(kind) {
    const title = uniqueTitle(kind === 'flow' ? '研究流程' : '未命名图稿', diagrams.map(item => item.title));
    const xml = kind === 'flow' ? flowchartTemplateXml() : blankDiagramXml(title);
    persist({ id: newId(), title, xml });
    setPendingDelete('');
    setConfirmDelete(false);
    setNotice(kind === 'flow' ? '已放入研究流程' : '已新建空白图稿');
  }

  function setRail(open) {
    setRailOpen(open);
    safeSet('sparkseed.studio.drawio.rail', String(open));
  }

  function deleteDiagram(id) {
    const target = diagrams.find(item => item.id === id);
    if (!target) return;
    const next = removeDiagram(id);
    setDiagrams(next);
    if (activeId === id) setActiveId(next[0]?.id || '');
    setPendingDelete('');
    setConfirmDelete(false);
    setEditingId('');
    setNotice(`已删除「${target.title}」。`);
  }

  function loadEditor(xml) {
    const target = frame.current?.contentWindow;
    if (!target || !readyRef.current) return;
    target.postMessage(JSON.stringify({ action: 'load', xml, autosave: 1, fit: 1, title: active?.title || '图稿' }), drawioEmbedOrigin);
  }

  useEffect(() => {
    function receive(event) {
      if (event.origin !== drawioEmbedOrigin || event.source !== frame.current?.contentWindow) return;
      let message = event.data;
      if (typeof message === 'string') {
        try { message = JSON.parse(message); } catch { return; }
      }
      if (!message || typeof message !== 'object') return;
      if (message.event === 'init') {
        readyRef.current = true;
        if (connectTimer.current) clearTimeout(connectTimer.current);
        setReady(true);
        setOnline(true);
      }
      if (message.event === 'load') {
        diagramReadyRef.current = true;
        setDiagramReady(true);
        setOnline(true);
      }
      if ((message.event === 'autosave' || message.event === 'save') && typeof message.xml === 'string' && activeId) {
        persist({ id: activeId, title: active?.title || '未命名图稿', xml: message.xml });
        setNotice('图稿已保存到本机。');
      }
      if (message.event === 'export') {
        if (exportTimer.current) clearTimeout(exportTimer.current);
        const payload = message.data || message.xml;
        if (!payload) {
          setNotice('draw.io 没有返回可下载的文件。');
          return;
        }
        const format = message.format === 'png' ? 'png' : message.format === 'xmlsvg' || message.format === 'svg' ? 'svg' : 'drawio';
        const name = `${fileStem(active?.title)}.${format}`;
        if (String(payload).startsWith('data:')) {
          const link = document.createElement('a');
          link.href = payload;
          link.download = name;
          link.click();
        } else download(name, payload, format === 'svg' ? 'image/svg+xml' : 'application/xml');
        setNotice(`已导出 ${name}`);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [activeId, active?.title]);

  useEffect(() => {
    if (!ready || !active) return undefined;
    diagramReadyRef.current = false;
    setDiagramReady(false);
    loadEditor(active.xml);
    const timer = setTimeout(() => {
      if (!diagramReadyRef.current) {
        setOnline(false);
        setNotice('draw.io 没有载入这张图，先用本机画板。');
      }
    }, 8000);
    return () => clearTimeout(timer);
  }, [ready, activeId]);

  useEffect(() => {
    if (!active) {
      readyRef.current = false;
      diagramReadyRef.current = false;
      setReady(false);
      setDiagramReady(false);
      return;
    }
    if (readyRef.current) return;
    setOnline(true);
    const timer = setTimeout(() => {
      if (!readyRef.current) setOnline(false);
    }, 8000);
    return () => clearTimeout(timer);
  }, [active?.id, editorEpoch]);

  useEffect(() => () => {
    if (exportTimer.current) clearTimeout(exportTimer.current);
    if (connectTimer.current) clearTimeout(connectTimer.current);
  }, []);

  function watchEditorLoad() {
    if (connectTimer.current) clearTimeout(connectTimer.current);
    connectTimer.current = setTimeout(() => {
      if (!readyRef.current) setOnline(false);
    }, 2500);
  }

  async function exportLocal(format) {
    if (!active) return;
    if (format === 'drawio') {
      download(`${fileStem(active.title)}.drawio`, active.xml, 'application/xml');
      setNotice('已导出 .drawio 文件。');
      return;
    }
    const svg = diagramSvg(active.xml, active.title);
    if (format === 'svg') {
      download(`${fileStem(active.title)}.svg`, svg, 'image/svg+xml');
      setNotice('已按本机画板导出 SVG。');
      return;
    }
    const png = await svgToPng(svg);
    if (!png) {
      setNotice('PNG 没有生成成功。');
      return;
    }
    download(`${fileStem(active.title)}.png`, png, 'image/png');
    setNotice('已按本机画板导出 PNG。');
  }

  function exportDiagram(format) {
    if (online && diagramReady && frame.current?.contentWindow) {
      setNotice('正在导出…');
      frame.current.contentWindow.postMessage(JSON.stringify({
        action: 'export', format: format === 'drawio' ? 'xml' : format, spin: '导出中',
      }), drawioEmbedOrigin);
      if (exportTimer.current) clearTimeout(exportTimer.current);
      exportTimer.current = setTimeout(() => {
        void exportLocal(format).then(() => setNotice(format === 'drawio'
          ? 'draw.io 没有返回文件，已改用本机保存的 .drawio。'
          : 'draw.io 没有返回文件，已改用本机画板导出。'));
      }, 2500);
      return;
    }
    void exportLocal(format);
  }

  const status = !active ? '未选择图稿' : diagramReady ? '已连接' : online ? '正在连接' : '本机画板';

  return <div className="studio-drawio" aria-label="Draw 画板" data-rail={railOpen ? 'open' : 'collapsed'}>
    <aside className="studio-drawio-rail" aria-label="图稿栏">
      {railOpen ? <>
        <div className="studio-drawio-rail-head">
          <strong>图稿</strong>
          <div className="inline-actions">
            <button type="button" className="quiet icon-label" onClick={() => create('blank')}><Icon name="plus" />空白图</button>
            <button type="button" className="quiet icon-only-btn" title="收起图稿栏" aria-label="收起图稿栏" onClick={() => setRail(false)}>
              <Icon name="sidebar" />
            </button>
          </div>
        </div>
        <div className="studio-drawio-rail-body">
          <button type="button" className="quiet studio-drawio-template" onClick={() => create('flow')}>研究流程模板</button>
          <div className="studio-drawio-list">
            {diagrams.map(item => <div key={item.id} className="studio-drawio-item" data-current={item.id === activeId || undefined}>
              <button type="button" className="studio-drawio-open" aria-current={item.id === activeId || undefined}
                onClick={() => { setActiveId(item.id); setConfirmDelete(false); setPendingDelete(''); setEditingId(''); }}>
                <strong>{item.title}</strong>
                <span>{item.updated ? new Date(item.updated).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '未保存'}</span>
              </button>
              {pendingDelete === item.id ? <div className="studio-drawio-item-confirm">
                <button type="button" className="quiet studio-drawio-danger" onClick={() => deleteDiagram(item.id)}>删除</button>
                <button type="button" className="quiet" onClick={() => setPendingDelete('')}>取消</button>
              </div> : <button type="button" className="quiet icon-only-btn studio-drawio-item-delete"
                title={`删除「${item.title}」`} aria-label={`删除「${item.title}」`}
                onClick={() => { setPendingDelete(item.id); setConfirmDelete(false); }}>
                <Icon name="trash" />
              </button>}
            </div>)}
            {!diagrams.length && <p className="studio-drawio-empty">暂无图稿</p>}
          </div>
        </div>
      </> : <div className="studio-drawio-rail-collapsed-head">
        <button type="button" className="quiet icon-only-btn" title="展开图稿栏" aria-label="展开图稿栏" onClick={() => setRail(true)}>
          <Icon name="sidebar" />
        </button>
      </div>}
    </aside>

    <section className="studio-drawio-stage">
      {active && <header className="studio-drawio-toolbar">
        <label>
          <span className="visually-hidden">图稿标题</span>
          <input value={active.title || ''} maxLength={80} placeholder="图稿标题"
            onChange={event => persist({ ...active, title: event.target.value })}
            onBlur={() => { if (diagramReadyRef.current && active) loadEditor(active.xml); }} />
        </label>
        <span className="studio-drawio-status" data-online={diagramReady}>{status}</span>
        <div className="inline-actions">
          <button type="button" className="quiet" onClick={() => exportDiagram('svg')}>导出 SVG</button>
          <button type="button" className="quiet" onClick={() => exportDiagram('png')}>导出 PNG</button>
          <button type="button" className="quiet" onClick={() => exportDiagram('drawio')}>导出 .drawio</button>
          {!confirmDelete ? <button type="button" className="quiet" onClick={() => { setConfirmDelete(true); setPendingDelete(''); }}>删除图稿</button>
            : <>
              <button type="button" className="quiet studio-drawio-danger" onClick={() => deleteDiagram(active.id)}>确认删除「{active?.title}」</button>
              <button type="button" className="quiet" onClick={() => setConfirmDelete(false)}>取消</button>
            </>}
        </div>
      </header>}

      {!active ? <div className="studio-drawio-placeholder">
        <Icon name="flow" />
        <h2>图稿</h2>
        <div className="inline-actions">
          <button type="button" className="primary" onClick={() => create('blank')}>新建空白图</button>
          <button type="button" onClick={() => create('flow')}>研究流程模板</button>
        </div>
      </div> : <>
        <div className="studio-drawio-canvas-host">
          <iframe key={`${editorEpoch}-${isDarkTheme ? 'dark' : 'light'}`} ref={frame} className="studio-drawio-frame" title="draw.io 编辑器" data-ready={diagramReady ? 'true' : undefined}
            src={drawioEditorUrl({ dark: isDarkTheme })} onLoad={watchEditorLoad} onError={() => setOnline(false)} />
          {!diagramReady && <div className="studio-drawio-offline">
            <p>{online ? '正在连接 draw.io' : '本机画板'}</p>
            <LocalBoard shapes={shapes} edges={edges} shapeById={shapeById} editingId={editingId} editingText={editingText}
              setEditingText={setEditingText} setEditingId={setEditingId} onRename={shapeId => {
                persist({ ...active, xml: renameShape(active.xml, shapeId, editingText) });
                setEditingId('');
                setNotice('节点文字已保存。');
              }} />
            {!online && <button type="button" className="quiet" onClick={() => {
              readyRef.current = false;
              diagramReadyRef.current = false;
              setReady(false);
              setDiagramReady(false);
              setOnline(true);
              setEditorEpoch(value => value + 1);
            }}>重新连接 draw.io</button>}
          </div>}
        </div>
      </>}
      {notice && <p className="studio-drawio-notice" role="status">{notice}</p>}
    </section>
  </div>;
}
