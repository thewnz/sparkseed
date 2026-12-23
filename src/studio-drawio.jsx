import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import {
  blankDiagramXml, diagramShapes, drawioEditorUrl, drawioEmbedOrigin, flowchartTemplateXml,
  readDiagrams, removeDiagram, renameShape, upsertDiagram,
} from './drawio-diagrams.mjs';
import './studio-drawio.css';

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

export function StudioDrawio() {
  const frame = useRef(null);
  const [diagrams, setDiagrams] = useState(() => readDiagrams());
  const [activeId, setActiveId] = useState(() => readDiagrams()[0]?.id || '');
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const active = diagrams.find(item => item.id === activeId) || null;
  const shapes = useMemo(() => diagramShapes(active?.xml || ''), [active?.xml]);

  function persist(next) {
    const saved = upsertDiagram(next);
    setDiagrams(readDiagrams());
    setActiveId(saved.id);
    return saved;
  }

  function create(kind) {
    const title = kind === 'flow' ? '研究流程' : '未命名图稿';
    const xml = kind === 'flow' ? flowchartTemplateXml() : blankDiagramXml(title);
    persist({ id: newId(), title, xml });
    setNotice(kind === 'flow' ? '已放入研究流程模板，可直接改节点。' : '已新建空白图稿。');
  }

  function loadEditor(xml) {
    const target = frame.current?.contentWindow;
    if (!target || !ready) return;
    target.postMessage(JSON.stringify({ action: 'load', xml, autosave: 1, title: active?.title || '图稿' }), drawioEmbedOrigin);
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
        setReady(true);
        setOnline(true);
      }
      if ((message.event === 'autosave' || message.event === 'save') && typeof message.xml === 'string' && activeId) {
        persist({ id: activeId, title: active?.title || '未命名图稿', xml: message.xml });
        setNotice('图稿已保存到本机。');
      }
      if (message.event === 'export' && message.data) {
        const format = message.format === 'png' ? 'png' : message.format === 'xmlsvg' || message.format === 'svg' ? 'svg' : 'xml';
        const name = `${(active?.title || 'sparkseed-drawio').replace(/[\\/:*?"<>|]+/g, '_')}.${format === 'xml' ? 'drawio' : format}`;
        if (String(message.data).startsWith('data:')) {
          const link = document.createElement('a');
          link.href = message.data;
          link.download = name;
          link.click();
        } else download(name, message.data, format === 'svg' ? 'image/svg+xml' : 'application/xml');
        setNotice(`已导出 ${name}`);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [activeId, active?.title]);

  useEffect(() => {
    if (ready && active) loadEditor(active.xml);
  }, [ready, activeId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!ready) setOnline(false);
    }, 8000);
    return () => clearTimeout(timer);
  }, [ready]);

  function exportDiagram(format) {
    if (online && ready && frame.current?.contentWindow) {
      frame.current.contentWindow.postMessage(JSON.stringify({
        action: 'export', format: format === 'drawio' ? 'xml' : format, spin: '导出中',
      }), drawioEmbedOrigin);
      return;
    }
    if (!active) return;
    download(`${active.title || '图稿'}.drawio`, active.xml, 'application/xml');
    setNotice('已导出 .drawio 文件。');
  }

  return <div className="studio-drawio" aria-label="Draw.io 画板">
    <aside className="studio-drawio-rail">
      <div className="studio-drawio-rail-head">
        <strong>图稿</strong>
        <button type="button" className="quiet icon-label" onClick={() => create('blank')}><Icon name="plus" />空白</button>
      </div>
      <button type="button" className="quiet studio-drawio-template" onClick={() => create('flow')}>放入研究流程模板</button>
      <div className="studio-drawio-list">
        {diagrams.map(item => <button key={item.id} type="button" className="studio-drawio-item"
          aria-current={item.id === activeId || undefined} onClick={() => { setActiveId(item.id); setConfirmDelete(false); }}>
          <strong>{item.title}</strong>
          <span>{item.updated ? new Date(item.updated).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '未保存'}</span>
        </button>)}
        {!diagrams.length && <p className="studio-drawio-empty">还没有图稿。先建一张空白图，或放入研究流程模板。</p>}
      </div>
    </aside>

    <section className="studio-drawio-stage">
      <header className="studio-drawio-toolbar">
        <label>
          <span className="visually-hidden">图稿标题</span>
          <input value={active?.title || ''} maxLength={80} placeholder="图稿标题" disabled={!active}
            onChange={event => active && persist({ ...active, title: event.target.value })} />
        </label>
        <span className="studio-drawio-status" data-online={online && ready}>{online && ready ? 'draw.io 已就绪' : online ? '正在打开 draw.io' : '当前使用本机画板'}</span>
        <div className="inline-actions">
          <button type="button" className="quiet" disabled={!active} onClick={() => exportDiagram('svg')}>导出 SVG</button>
          <button type="button" className="quiet" disabled={!active} onClick={() => exportDiagram('png')}>导出 PNG</button>
          <button type="button" className="quiet" disabled={!active} onClick={() => exportDiagram('drawio')}>导出 .drawio</button>
          <button type="button" className="quiet" disabled={!active} onClick={() => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            const next = removeDiagram(active.id);
            setDiagrams(next);
            setActiveId(next[0]?.id || '');
            setConfirmDelete(false);
            setNotice('图稿已删除。');
          }}>{confirmDelete ? '再次点击确认删除' : '删除图稿'}</button>
        </div>
      </header>

      {!active ? <div className="studio-drawio-placeholder">
        <Icon name="flow" />
        <h2>在这里用 draw.io 画流程图、架构图和示意图</h2>
        <p>这一页和 AI 出图分开。画好的图保存在本机，可导出 SVG、PNG 或 .drawio。</p>
        <div className="inline-actions">
          <button type="button" className="primary" onClick={() => create('blank')}>新建空白图</button>
          <button type="button" onClick={() => create('flow')}>使用研究流程模板</button>
        </div>
      </div> : <>
        <iframe ref={frame} className="studio-drawio-frame" title="draw.io 编辑器" hidden={!online}
          src={drawioEditorUrl()} onError={() => setOnline(false)} />
        {!online && <div className="studio-drawio-offline">
          <p>暂时打不开在线 draw.io。下面是本机画板，改过的节点仍保存为 .drawio，联网后可回到完整编辑器继续改。</p>
          <div className="studio-drawio-board">
            {shapes.map(shape => <button key={shape.id} type="button" className="studio-drawio-shape"
              style={{ left: shape.x, top: shape.y, width: shape.width, height: shape.height }}
              onClick={() => {
                const value = window.prompt('节点文字', shape.value);
                if (value == null) return;
                persist({ ...active, xml: renameShape(active.xml, shape.id, value) });
              }}>{shape.value || '未命名节点'}</button>)}
            {!shapes.length && <p>这张图还没有节点。联网后可在 draw.io 里添加形状和连线。</p>}
          </div>
          <button type="button" className="quiet" onClick={() => { setReady(false); setOnline(true); }}>重新连接 draw.io</button>
        </div>}
      </>}
      {notice && <p className="studio-drawio-notice" role="status">{notice}</p>}
    </section>
  </div>;
}
