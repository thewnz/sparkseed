import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons.jsx';
import { safeGet, safeSet } from './safe-storage.mjs';

const storageKey = 'sparkseed.star.preferences';
const qualities = { performance: '流畅', balanced: '精细', cinematic: '电影' };
const defaults = { quality: 'cinematic', brightness: 1, motion: true, links: true };

export function loadStarPreferences() {
  try {
    const saved = JSON.parse(safeGet(storageKey) || 'null');
    return {
      quality: Object.hasOwn(qualities, saved?.quality) ? saved.quality : defaults.quality,
      brightness: Number.isFinite(saved?.brightness) ? Math.max(.3, Math.min(1.5, saved.brightness)) : 1,
      motion: saved?.motion !== false,
      links: saved?.links !== false,
    };
  } catch { return { ...defaults }; }
}

export function saveStarPreferences(value) {
  safeSet(storageKey, JSON.stringify(value));
}

export function StarPreferences({ value, onChange, close, info, reducedMotion }) {
  const dialog = useRef(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    element?.querySelector('select')?.focus();
    return () => { if (element?.open) element.close(); };
  }, []);
  return createPortal(<dialog ref={dialog} className="star-preferences" aria-labelledby="star-preferences-title"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation(); }}
    onClick={event => {
      if (event.target === event.currentTarget) {
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }
    }}>
    <header className="star-pref-header">
      <div className="star-pref-title">
        <Icon name="sliders" />
        <h2 id="star-preferences-title">星图偏好</h2>
      </div>
      <button type="button" className="quiet icon-only-btn"
        onClick={close} aria-label="关闭星图偏好" title="关闭 (Esc)"><Icon name="close" /></button>
    </header>

    <div className="star-pref-list">
      <label className="star-pref-row">
        <span className="star-pref-label">渲染画质</span>
        <select autoFocus value={value.quality} onChange={event => onChange({ quality: event.target.value })}>
          {Object.entries(qualities).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>

      <label className="star-pref-row">
        <span className="star-pref-label">星云亮度</span>
        <span className="star-brightness">
          <input type="range" min=".3" max="1.5" step=".05" value={value.brightness}
            onChange={event => onChange({ brightness: Number(event.target.value) })} />
          <output>{Math.round(value.brightness * 100)}%</output>
        </span>
      </label>

      <label className="star-pref-row">
        <span className="star-pref-label">动态星空</span>
        <input type="checkbox" role="switch" className="star-switch" checked={value.motion && !reducedMotion} disabled={reducedMotion}
          onChange={event => onChange({ motion: event.target.checked })} />
      </label>

      <label className="star-pref-row">
        <span className="star-pref-label">灵感连线</span>
        <input type="checkbox" role="switch" className="star-switch" checked={value.links}
          onChange={event => onChange({ links: event.target.checked })} />
      </label>
    </div>

    {reducedMotion && <p className="star-pref-notice" role="status">系统已开启减弱动态效果。</p>}

    <p className="star-render-info">{info === undefined ? '正在初始化渲染器…' : info
      ? [info.width + ' × ' + info.height, info.hdr ? 'HDR' : 'SDR', Number.isFinite(info.fps) && info.fps + ' fps'].filter(Boolean).join(' · ')
      : '兼容星空渲染 · 星点可用'}</p>
  </dialog>, document.body);
}
